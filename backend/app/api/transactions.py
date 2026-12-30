import uuid
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import (Ctx, audit, can_see, current_ctx, last_day_clamp, month_bounds, month_param, notify,
                          visible)
from app.core.db import get_db
from app.models import Expense, Income, RecurringTransaction, SalarySchedule, User
from app.schemas.schemas import (ConfirmIn, ExpenseIn, ExpenseUpdateIn, IncomeIn, IncomeUpdateIn, PayIn,
                                 RecurringIn, SalaryIn)
from app.services.ledger import (build_splits, ensure_month_salaries, member_names, month_settlement, replace_splits)
from app.services.serializers import expense_out, income_out, m

router = APIRouter(tags=["movimentações"])


def _get(db, model, id_, ctx):
    obj = db.get(model, id_)
    if not obj or not can_see(obj, ctx):  # 404 também para dados privados do parceiro
        raise HTTPException(404, "Registro não encontrado.")
    return obj


# ---------------- Receitas ----------------
@router.get("/incomes")
def list_incomes(ym: str = Depends(month_param), scope: str = Query("all", pattern="^(all|mine|shared)$"),
                 ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    ensure_month_salaries(db, ctx)
    db.commit()
    start, end = month_bounds(ym)
    q_ = select(Income).where(visible(Income, ctx), Income.expected_date >= start, Income.expected_date < end)
    if scope == "mine":
        q_ = q_.where(Income.owner_id == ctx.uid)
    if scope == "shared":
        q_ = q_.where(Income.visibility == "shared")
    return [income_out(i, ctx) for i in db.scalars(q_.order_by(Income.expected_date))]


@router.post("/incomes", status_code=201)
def create_income(data: IncomeIn, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    inc = Income(couple_id=ctx.couple_id, owner_id=ctx.uid, **data.model_dump())
    if inc.status == "received" and not inc.received_date:
        inc.received_date = inc.expected_date
    if inc.status == "expected":
        inc.received_date = None
    db.add(inc)
    db.flush()
    audit(db, ctx, "income", inc.id, "create", {"amount": m(inc.amount)}, inc.visibility)
    db.commit()
    return income_out(inc, ctx)


@router.patch("/incomes/{id}")
def update_income(id: uuid.UUID, data: IncomeUpdateIn, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    inc = _get(db, Income, id, ctx)
    if inc.owner_id != ctx.uid:
        raise HTTPException(403, "Só quem registrou a receita pode alterá-la.")
    changes = data.model_dump(exclude_none=True)
    for k, v in changes.items():
        setattr(inc, k, v)
    audit(db, ctx, "income", inc.id, "update", {k: str(v) for k, v in changes.items()}, inc.visibility)
    db.commit()
    return income_out(inc, ctx)


@router.post("/incomes/{id}/confirm")
def confirm_income(id: uuid.UUID, data: ConfirmIn, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    """Confirmação explícita: a chegada da data prevista nunca marca a receita como recebida."""
    inc = _get(db, Income, id, ctx)
    if inc.owner_id != ctx.uid:
        raise HTTPException(403, "Só quem recebe pode confirmar o recebimento.")
    if inc.status == "received":
        raise HTTPException(409, "Este recebimento já foi confirmado.")
    if data.amount:
        inc.amount = data.amount
    inc.status, inc.received_date = "received", data.received_date or date.today()
    audit(db, ctx, "income", inc.id, "confirm", {"amount": m(inc.amount)}, inc.visibility)
    notify(db, ctx.user, ctx.couple_id, "salary_confirmed", "Recebimento confirmado",
           f"{inc.description}: R$ {m(inc.amount)} registrado.", f"confirmed:{inc.id}", "/receitas")
    db.commit()
    return income_out(inc, ctx)


@router.delete("/incomes/{id}", status_code=204)
def delete_income(id: uuid.UUID, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    inc = _get(db, Income, id, ctx)
    if inc.owner_id != ctx.uid:
        raise HTTPException(403, "Só quem registrou a receita pode excluí-la.")
    audit(db, ctx, "income", inc.id, "delete", {"description": inc.description}, inc.visibility)
    db.delete(inc)
    db.commit()


# ---------------- Salários recorrentes ----------------
def _sched_out(s, ctx):
    return {"id": str(s.id), "description": s.description, "amount": m(s.amount), "day_of_month": s.day_of_month,
            "active": s.active, "visibility": s.visibility, "user_id": str(s.user_id), "mine": s.user_id == ctx.uid}


@router.get("/salary-schedules")
def list_schedules(ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    rows = db.scalars(select(SalarySchedule).where(SalarySchedule.couple_id == ctx.couple_id,
                                                   SalarySchedule.user_id == ctx.uid))  # privado por padrão
    return [_sched_out(s, ctx) for s in rows]


@router.post("/salary-schedules", status_code=201)
def create_schedule(data: SalaryIn, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    s = SalarySchedule(couple_id=ctx.couple_id, user_id=ctx.uid, **data.model_dump())
    db.add(s)
    db.flush()
    ensure_month_salaries(db, ctx)
    db.commit()
    return _sched_out(s, ctx)


@router.patch("/salary-schedules/{id}")
def update_schedule(id: uuid.UUID, data: SalaryIn, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    s = db.get(SalarySchedule, id)
    if not s or s.user_id != ctx.uid:
        raise HTTPException(404, "Salário não encontrado.")
    for k, v in data.model_dump().items():
        setattr(s, k, v)
    # propaga ao lançamento previsto do mês corrente, se ainda não foi recebido
    cur = db.scalar(select(Income).where(Income.schedule_id == s.id,
                                         Income.schedule_month == date.today().strftime("%Y-%m"),
                                         Income.status == "expected"))
    if cur:
        cur.amount, cur.visibility, cur.description = s.amount, s.visibility, s.description
        cur.expected_date = last_day_clamp(date.today().year, date.today().month, s.day_of_month)
    db.commit()
    return _sched_out(s, ctx)


@router.delete("/salary-schedules/{id}", status_code=204)
def delete_schedule(id: uuid.UUID, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    s = db.get(SalarySchedule, id)
    if not s or s.user_id != ctx.uid:
        raise HTTPException(404, "Salário não encontrado.")
    db.delete(s)
    db.commit()


# ---------------- Despesas ----------------
@router.get("/expenses")
def list_expenses(ym: str = Depends(month_param), scope: str = Query("all", pattern="^(all|mine|shared|private)$"),
                  status: str | None = Query(None, pattern="^(pending|paid)$"),
                  ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    start, end = month_bounds(ym)
    q_ = select(Expense).where(visible(Expense, ctx), Expense.due_date >= start, Expense.due_date < end)
    if scope == "mine":
        q_ = q_.where(Expense.owner_id == ctx.uid)
    elif scope in ("shared", "private"):
        q_ = q_.where(Expense.visibility == scope)
    if status:
        q_ = q_.where(Expense.status == status)
    names = member_names(db, ctx)
    return [expense_out(e, ctx, names) for e in db.scalars(q_.order_by(Expense.due_date, Expense.name))]


def _check_category(db, ctx, cid):
    if cid:
        from app.models import Category
        c = db.get(Category, cid)
        if not c or c.couple_id != ctx.couple_id:
            raise HTTPException(422, "Categoria inválida.")


@router.post("/expenses", status_code=201)
def create_expense(data: ExpenseIn, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    _check_category(db, ctx, data.category_id)
    payer = data.payer_id or ctx.uid
    if data.visibility == "private":
        payer = ctx.uid  # despesa individual é sempre do próprio usuário
    if payer not in ctx.member_ids:
        raise HTTPException(422, "O responsável precisa ser integrante do espaço.")
    e = Expense(couple_id=ctx.couple_id, owner_id=payer, name=data.name, amount=data.amount,
                category_id=data.category_id, due_date=data.due_date, payment_method=data.payment_method,
                recurrence=data.recurrence, notes=data.notes, visibility=data.visibility,
                split_mode=data.split_mode if data.visibility == "shared" else "equal")
    if data.paid_date:
        e.status, e.paid_date = "paid", data.paid_date
    if data.visibility == "shared":
        replace_splits(e, build_splits(db, ctx, data.amount, data.split_mode, data.custom_split))
    db.add(e)
    db.flush()
    audit(db, ctx, "expense", e.id, "create", {"name": e.name, "amount": m(e.amount)}, e.visibility)
    if e.visibility == "shared":
        for uid in ctx.member_ids:
            if uid != ctx.uid:
                partner = db.get(User, uid)
                notify(db, partner, ctx.couple_id, "shared_expense", "Nova despesa compartilhada",
                       f"{ctx.user.name} adicionou {e.name} (R$ {m(e.amount)}).", f"exp:{e.id}:{uid}", "/despesas")
    db.commit()
    return expense_out(e, ctx, member_names(db, ctx))


@router.patch("/expenses/{id}")
def update_expense(id: uuid.UUID, data: ExpenseUpdateIn, ctx: Ctx = Depends(current_ctx),
                   db: Session = Depends(get_db)):
    e = _get(db, Expense, id, ctx)
    changes = data.model_dump(exclude_none=True, exclude={"custom_split"})
    _check_category(db, ctx, changes.get("category_id"))
    for k, v in changes.items():
        setattr(e, k, v)
    if e.visibility == "shared" and (data.amount or data.split_mode or data.custom_split):
        replace_splits(e, build_splits(db, ctx, e.amount, e.split_mode, data.custom_split))
    audit(db, ctx, "expense", e.id, "update", {k: str(v) for k, v in changes.items()}, e.visibility)
    db.commit()
    return expense_out(e, ctx, member_names(db, ctx))


@router.post("/expenses/{id}/pay")
def pay_expense(id: uuid.UUID, data: PayIn, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    e = _get(db, Expense, id, ctx)
    if e.status == "paid":
        raise HTTPException(409, "Esta despesa já foi paga.")
    e.status, e.paid_date = "paid", data.paid_date or date.today()
    if data.payment_method:
        e.payment_method = data.payment_method
    audit(db, ctx, "expense", e.id, "pay", {"amount": m(e.amount)}, e.visibility)
    db.commit()
    return expense_out(e, ctx, member_names(db, ctx))


@router.delete("/expenses/{id}", status_code=204)
def delete_expense(id: uuid.UUID, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    e = _get(db, Expense, id, ctx)
    audit(db, ctx, "expense", e.id, "delete", {"name": e.name, "amount": m(e.amount)}, e.visibility)
    db.delete(e)
    db.commit()


@router.get("/settlements")
def settlements(ym: str = Depends(month_param), ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    res = month_settlement(db, ctx, ym)
    names = member_names(db, ctx)
    return {"month": ym, "members": [{"user_id": k, "name": names.get(uuid.UUID(k), ""), "paid": m(v["paid"]),
                                      "should_pay": m(v["should_pay"]), "balance": m(v["balance"])}
                                     for k, v in res["members"].items()],
            "transfer": None if not res["transfer"] else {
                "from": names.get(uuid.UUID(res["transfer"]["from"]), ""),
                "to": names.get(uuid.UUID(res["transfer"]["to"]), ""), "amount": m(res["transfer"]["amount"])},
            "note": "Cálculo informativo. O Entre Nós não realiza transferências bancárias."}


# ---------------- Gastos recorrentes ----------------
def _rec_out(r):
    return {"id": str(r.id), "name": r.name, "amount": m(r.amount), "day_of_month": r.day_of_month,
            "visibility": r.visibility, "split_mode": r.split_mode, "active": r.active,
            "category_id": str(r.category_id) if r.category_id else None}


@router.get("/recurring")
def list_recurring(ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    rows = db.scalars(select(RecurringTransaction).where(visible(RecurringTransaction, ctx)))
    return [_rec_out(r) for r in rows]


@router.post("/recurring", status_code=201)
def create_recurring(data: RecurringIn, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    _check_category(db, ctx, data.category_id)
    r = RecurringTransaction(couple_id=ctx.couple_id, owner_id=ctx.uid, **data.model_dump())
    db.add(r)
    db.commit()
    return _rec_out(r)


@router.delete("/recurring/{id}", status_code=204)
def delete_recurring(id: uuid.UUID, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    r = _get(db, RecurringTransaction, id, ctx)
    db.delete(r)
    db.commit()


@router.post("/recurring/generate")
def generate_recurring(ym: str = Depends(month_param), ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    """Gera os lançamentos do mês uma única vez por recorrência (sem duplicar)."""
    y, mo = map(int, ym.split("-"))
    created = skipped = 0
    for r in db.scalars(select(RecurringTransaction).where(visible(RecurringTransaction, ctx),
                                                           RecurringTransaction.active.is_(True))):
        if db.scalar(select(Expense.id).where(Expense.recurring_id == r.id, Expense.recurring_month == ym)):
            skipped += 1
            continue
        e = Expense(couple_id=ctx.couple_id, owner_id=r.owner_id, name=r.name, amount=r.amount,
                    category_id=r.category_id, due_date=last_day_clamp(y, mo, r.day_of_month), recurrence="monthly",
                    visibility=r.visibility, split_mode=r.split_mode, recurring_id=r.id, recurring_month=ym)
        if r.visibility == "shared":
            replace_splits(e, build_splits(db, ctx, r.amount, r.split_mode, None))
        try:
            with db.begin_nested():
                db.add(e)
                db.flush()
            created += 1
        except IntegrityError:
            skipped += 1
    db.commit()
    return {"month": ym, "created": created, "skipped": skipped}


@router.get("/recurring/suggestions")
def recurring_suggestions(ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    """Despesas com o mesmo nome em 2+ meses distintos e ainda sem recorrência cadastrada."""
    rows = db.scalars(select(Expense).where(visible(Expense, ctx), Expense.recurring_id.is_(None))).all()
    groups: dict[str, list[Expense]] = {}
    for e in rows:
        groups.setdefault(e.name.strip().lower(), []).append(e)
    existing = {r.name.strip().lower() for r in db.scalars(select(RecurringTransaction).where(visible(RecurringTransaction, ctx)))}
    out = []
    for key, items in groups.items():
        months = {e.due_date.strftime("%Y-%m") for e in items}
        if len(months) >= 2 and key not in existing:
            last = sorted(items, key=lambda e: e.due_date)[-1]
            out.append({"name": last.name, "amount": m(last.amount), "day_of_month": last.due_date.day,
                        "visibility": last.visibility, "category_id": str(last.category_id) if last.category_id else None,
                        "occurrences": len(months)})
    return out
