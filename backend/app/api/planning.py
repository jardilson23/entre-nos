import uuid
from datetime import date, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import Ctx, audit, can_see, current_ctx, month_bounds, month_param, notify, visible
from app.core.db import get_db
from app.models import (BudgetAllocation, Debt, DebtPayment, Expense, Goal, GoalContribution, MonthlyBudget, User)
from app.schemas.schemas import BudgetIn, ContributionIn, DebtIn, DebtPaymentIn, GoalIn, GoalUpdateIn, PlannerIn
from app.services.finance import (ZERO, apply_debt_payment, budget_summary, goal_progress, goal_required_monthly,
                                  months_between, payoff_plan, q)
from app.services.ledger import goal_accumulated, member_names
from app.services.serializers import debt_out, m

router = APIRouter(tags=["planejamento"])


# ---------------- Dívidas ----------------
@router.get("/debts")
def list_debts(purpose: str | None = Query(None, pattern="^(house|personal|travel|other)$"),
               ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    q_ = select(Debt).where(visible(Debt, ctx))
    if purpose:
        q_ = q_.where(Debt.purpose == purpose)
    names = member_names(db, ctx)
    rows = db.scalars(q_.order_by(Debt.status.desc(), Debt.next_due_date)).all()
    open_rows = [d for d in rows if d.status == "open"]
    return {"debts": [debt_out(d, ctx, names) for d in rows],
            "total_open_balance": m(sum((d.balance for d in open_rows), Decimal(0))),
            "monthly_commitment": m(sum((d.installment_amount for d in open_rows), Decimal(0)))}


@router.post("/debts", status_code=201)
def create_debt(data: DebtIn, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    vals = data.model_dump()
    balance = vals.pop("balance")
    d = Debt(couple_id=ctx.couple_id, owner_id=ctx.uid, balance=data.original_amount if balance is None else balance,
             **vals)
    d.status = "open" if d.balance > 0 else "paid"
    db.add(d)
    db.flush()
    audit(db, ctx, "debt", d.id, "create", {"description": d.description, "balance": m(d.balance)}, d.visibility)
    db.commit()
    return debt_out(d, ctx, member_names(db, ctx))


@router.post("/debts/{id}/payments", status_code=201)
def pay_debt(id: uuid.UUID, data: DebtPaymentIn, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    d = db.get(Debt, id)
    if not d or not can_see(d, ctx):
        raise HTTPException(404, "Dívida não encontrada.")
    if d.status == "paid":
        raise HTTPException(409, "Esta dívida já está quitada.")
    amount = q(data.amount or d.installment_amount)
    if amount > d.balance:
        amount = d.balance  # nunca paga mais que o saldo
    try:
        d.balance, d.installments_paid, d.status = apply_debt_payment(d.balance, d.installments_paid,
                                                                      d.installments_total, amount)
    except ValueError as e:
        raise HTTPException(422, str(e))
    if d.next_due_date and d.status == "open":
        nd = d.next_due_date
        y, mo = (nd.year + (nd.month == 12), nd.month % 12 + 1)
        from app.api.deps import last_day_clamp
        d.next_due_date = last_day_clamp(y, mo, nd.day)
    d.payments.append(DebtPayment(paid_by=ctx.uid, amount=amount, paid_on=data.paid_on or date.today()))
    audit(db, ctx, "debt", d.id, "payment", {"amount": m(amount), "balance": m(d.balance)}, d.visibility)
    db.commit()
    return debt_out(d, ctx, member_names(db, ctx))


@router.delete("/debts/{id}", status_code=204)
def delete_debt(id: uuid.UUID, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    d = db.get(Debt, id)
    if not d or not can_see(d, ctx):
        raise HTTPException(404, "Dívida não encontrada.")
    audit(db, ctx, "debt", d.id, "delete", {"description": d.description}, d.visibility)
    db.delete(d)
    db.commit()


@router.post("/debts/planner")
def planner(data: PlannerIn, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    debts = db.scalars(select(Debt).where(visible(Debt, ctx), Debt.status == "open")).all()
    items = [{"id": str(d.id), "balance": d.balance, "installment": d.installment_amount,
              "rate_monthly": d.interest_rate_monthly} for d in debts]
    base = payoff_plan(items)
    with_extra = payoff_plan(items, data.extra_monthly) if data.extra_monthly > 0 else None
    by_id = {str(d.id): d for d in debts}
    today = date.today()

    def eta(months):
        y, mo = today.year + (today.month - 1 + months) // 12, (today.month - 1 + months) % 12 + 1
        return f"{y}-{mo:02d}"

    def fmt(p):
        return None if p is None else {"months": p["months"], "feasible": p["feasible"],
                                       "payoff_month": eta(p["months"]) if p["feasible"] else None,
                                       "total_interest": m(p["total_interest"])}
    return {"total_debt": m(sum((d.balance for d in debts), Decimal(0))),
            "monthly_commitment": m(sum((d.installment_amount for d in debts), Decimal(0))),
            "priority": [{"id": i, "description": by_id[i].description, "creditor": by_id[i].creditor,
                          "rate": str(by_id[i].interest_rate_monthly), "balance": m(by_id[i].balance)}
                         for i in base["order"]],
            "current_pace": fmt(base), "with_extra": fmt(with_extra),
            "tips": ["Priorize as dívidas com maiores juros (método avalanche) e mantenha as demais em dia.",
                     "Antes de renegociar, compare o custo total (juros + tarifas), não só o valor da parcela."],
            "disclaimer": "Simulação educacional. Não substitui aconselhamento financeiro profissional."}


# ---------------- Metas ----------------
def goal_out(g: Goal, ctx, db, names, detail=False):
    acc = goal_accumulated(db, g.id)
    prog = goal_progress(g.target_amount, acc)
    today = date.today()
    months_left = months_between(today.strftime("%Y-%m"), g.deadline.strftime("%Y-%m")) if g.deadline else None
    required = goal_required_monthly(g.target_amount, acc, months_left) if months_left is not None else None
    by_user: dict[str, Decimal] = {}
    for c in g.contributions:
        by_user[str(c.user_id)] = by_user.get(str(c.user_id), ZERO) + c.amount
    out = {"id": str(g.id), "name": g.name, "kind": g.kind, "description": g.description,
           "target_amount": m(g.target_amount), "accumulated": m(acc), "percent": prog["percent"],
           "remaining": m(prog["remaining"]), "reached": prog["reached"],
           "deadline": g.deadline.isoformat() if g.deadline else None,
           "monthly_contribution": m(g.monthly_contribution),
           "required_monthly": m(required) if required is not None else None,
           "late": bool(g.deadline and g.deadline < today and not prog["reached"]),
           "by_member": [{"user_id": k, "name": names.get(uuid.UUID(k), ""), "total": m(v)} for k, v in by_user.items()],
           # Na v1 o valor é reservado virtualmente no planejamento; não há movimentação bancária real.
           "virtual": True}
    if detail:
        out["contributions"] = [{"id": str(c.id), "amount": m(c.amount), "contributed_on": c.contributed_on.isoformat(),
                                 "user_name": names.get(c.user_id, "")} for c in g.contributions]
    return out


def _goal(db, ctx, id_) -> Goal:
    g = db.get(Goal, id_)
    if not g or g.couple_id != ctx.couple_id:
        raise HTTPException(404, "Meta não encontrada.")
    return g


@router.get("/goals")
def list_goals(ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    names = member_names(db, ctx)
    return [goal_out(g, ctx, db, names) for g in db.scalars(
        select(Goal).where(Goal.couple_id == ctx.couple_id).order_by(Goal.created_at))]


@router.post("/goals", status_code=201)
def create_goal(data: GoalIn, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    g = Goal(couple_id=ctx.couple_id, created_by=ctx.uid, **data.model_dump())
    db.add(g)
    db.flush()
    audit(db, ctx, "goal", g.id, "create", {"name": g.name, "target": m(g.target_amount)})
    db.commit()
    return goal_out(g, ctx, db, member_names(db, ctx), True)


@router.get("/goals/{id}")
def get_goal(id: uuid.UUID, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    return goal_out(_goal(db, ctx, id), ctx, db, member_names(db, ctx), True)


@router.patch("/goals/{id}")
def update_goal(id: uuid.UUID, data: GoalUpdateIn, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    g = _goal(db, ctx, id)
    changes = data.model_dump(exclude_none=True)
    for k, v in changes.items():
        setattr(g, k, v)
    audit(db, ctx, "goal", g.id, "update", {k: str(v) for k, v in changes.items()})
    db.commit()
    return goal_out(g, ctx, db, member_names(db, ctx), True)


@router.delete("/goals/{id}", status_code=204)
def delete_goal(id: uuid.UUID, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    g = _goal(db, ctx, id)
    audit(db, ctx, "goal", g.id, "delete", {"name": g.name})
    db.delete(g)
    db.commit()


@router.post("/goals/{id}/contributions", status_code=201)
def contribute(id: uuid.UUID, data: ContributionIn, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    g = _goal(db, ctx, id)
    before = goal_progress(g.target_amount, goal_accumulated(db, g.id))["reached"]
    g.contributions.append(GoalContribution(user_id=ctx.uid, amount=data.amount,
                                            contributed_on=data.contributed_on or date.today()))
    db.flush()
    audit(db, ctx, "goal", g.id, "contribution", {"amount": m(data.amount)})
    if not before and goal_progress(g.target_amount, goal_accumulated(db, g.id))["reached"]:
        for uid in ctx.member_ids:
            notify(db, db.get(User, uid), ctx.couple_id, "goal_reached", f"Meta atingida: {g.name}",
                   "Vocês chegaram lá!", f"goal_reached:{g.id}", "/metas")
    db.commit()
    return goal_out(g, ctx, db, member_names(db, ctx), True)


# ---------------- Planejamento mensal ----------------
DEFAULT_BUCKETS = [("house", "Casa"), ("personal", "Despesas pessoais"), ("debts", "Dívidas"),
                   ("emergency", "Reserva de emergência"), ("travel", "Viagem"), ("free", "Dinheiro livre")]


def _month_sum(db, col, *conds):
    return Decimal(db.scalar(select(func.coalesce(func.sum(col), 0)).where(*conds)))


def realized_by_bucket(db: Session, ctx: Ctx, ym: str, goals: list[Goal]) -> dict[str, Decimal]:
    start, end = month_bounds(ym)
    out = {"house": _month_sum(db, Expense.amount, Expense.couple_id == ctx.couple_id, Expense.visibility == "shared",
                               Expense.status == "paid", Expense.paid_date >= start, Expense.paid_date < end),
           "personal": _month_sum(db, Expense.amount, Expense.couple_id == ctx.couple_id,
                                  Expense.owner_id == ctx.uid, Expense.visibility == "private",
                                  Expense.status == "paid", Expense.paid_date >= start, Expense.paid_date < end),
           "debts": _month_sum(db, DebtPayment.amount, DebtPayment.debt_id.in_(
               select(Debt.id).where(visible(Debt, ctx))), DebtPayment.paid_on >= start, DebtPayment.paid_on < end)}
    for g in goals:
        c = _month_sum(db, GoalContribution.amount, GoalContribution.goal_id == g.id,
                       GoalContribution.contributed_on >= start, GoalContribution.contributed_on < end)
        out[f"goal:{g.id}"] = c
        if g.kind in ("emergency", "travel"):
            out[g.kind] = out.get(g.kind, ZERO) + c
    return out


def budget_out(b: MonthlyBudget | None, ym: str, ctx, db, names) -> dict:
    goals = db.scalars(select(Goal).where(Goal.couple_id == ctx.couple_id)).all()
    realized = realized_by_bucket(db, ctx, ym, goals)
    allocs = [] if not b else sorted(b.allocations, key=lambda a: a.label)
    total = b.total_income if b else ZERO
    rows = []
    for a in allocs:
        real = realized.get(a.bucket)
        rows.append({"bucket": a.bucket, "label": a.label, "amount": m(a.amount),
                     "split": {k: m(v) for k, v in (a.split or {}).items()},
                     "realized": m(real) if real is not None else None,
                     "over": bool(real is not None and a.bucket != "free" and real > a.amount and a.amount > 0)})
    summ = budget_summary(total, [a.amount for a in allocs])
    return {"month": ym, "id": str(b.id) if b else None, "status": b.status if b else "draft",
            "total_income": m(total), "allocations": rows,
            "approvals": [{"user_id": u, "name": names.get(uuid.UUID(u), "")} for u in (b.approvals if b else [])],
            "my_approval": bool(b and str(ctx.uid) in (b.approvals or [])),
            "allocated": m(summ["allocated"]), "unallocated": m(summ["unallocated"]),
            "over_allocated": summ["over_allocated"],
            "goals": [{"id": str(g.id), "name": g.name} for g in goals],
            "note": "Valores planejados não são movimentações bancárias nem despesas realizadas."}


def _get_budget(db, ctx, ym):
    return db.scalar(select(MonthlyBudget).where(MonthlyBudget.couple_id == ctx.couple_id, MonthlyBudget.month == ym))


@router.get("/budgets")
def get_budget(ym: str = Depends(month_param), ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    return budget_out(_get_budget(db, ctx, ym), ym, ctx, db, member_names(db, ctx))


@router.put("/budgets")
def save_budget(data: BudgetIn, ym: str = Depends(month_param), ctx: Ctx = Depends(current_ctx),
                db: Session = Depends(get_db)):
    b = _get_budget(db, ctx, ym)
    if not b:
        b = MonthlyBudget(couple_id=ctx.couple_id, month=ym, status="draft", approvals=[])
        db.add(b)
    elif b.status in ("approved", "awaiting_approval"):
        # alterar um planejamento já enviado/aprovado exige nova aprovação do casal
        b.status, b.approvals = "awaiting_approval", [str(ctx.uid)]
    b.total_income = data.total_income
    b.allocations.clear()
    db.flush()
    valid_users = {str(u) for u in ctx.member_ids}
    for a in data.allocations:
        if any(k not in valid_users for k in a.split):
            raise HTTPException(422, "Contribuição individual com usuário fora do espaço.")
        b.allocations.append(BudgetAllocation(bucket=a.bucket, label=a.label, amount=a.amount,
                                              split={k: str(v) for k, v in a.split.items()}))
    audit(db, ctx, "budget", ym, "update", {"total": m(b.total_income), "status": b.status})
    db.commit()
    return budget_out(b, ym, ctx, db, member_names(db, ctx))


def _transition(ym, ctx, db, action):
    b = _get_budget(db, ctx, ym)
    if not b:
        raise HTTPException(404, "Crie o planejamento do mês primeiro.")
    if action == "submit":
        if b.status not in ("draft", "revision_required"):
            raise HTTPException(409, "O planejamento já foi enviado.")
        b.approvals = [str(ctx.uid)]
        b.status = "approved" if len(ctx.member_ids) == 1 else "awaiting_approval"
    elif action == "approve":
        if b.status != "awaiting_approval":
            raise HTTPException(409, "Não há planejamento aguardando aprovação.")
        if str(ctx.uid) not in b.approvals:
            b.approvals = [*b.approvals, str(ctx.uid)]
        if {str(u) for u in ctx.member_ids} <= set(b.approvals):
            b.status = "approved"
    elif action == "revision":
        if b.status not in ("awaiting_approval", "approved"):
            raise HTTPException(409, "Só é possível pedir revisão de um planejamento enviado.")
        b.status, b.approvals = "revision_required", []
    audit(db, ctx, "budget", ym, action, {"status": b.status})
    db.commit()
    return budget_out(b, ym, ctx, db, member_names(db, ctx))


@router.post("/budgets/submit")
def submit_budget(ym: str = Depends(month_param), ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    return _transition(ym, ctx, db, "submit")


@router.post("/budgets/approve")
def approve_budget(ym: str = Depends(month_param), ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    return _transition(ym, ctx, db, "approve")


@router.post("/budgets/request-revision")
def revision_budget(ym: str = Depends(month_param), ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    return _transition(ym, ctx, db, "revision")


@router.get("/budgets/history")
def budget_history(ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    rows = db.scalars(select(MonthlyBudget).where(MonthlyBudget.couple_id == ctx.couple_id)
                      .order_by(MonthlyBudget.month.desc()).limit(12))
    return [{"month": b.month, "status": b.status, "total_income": m(b.total_income),
             "allocated": m(sum((a.amount for a in b.allocations), Decimal(0)))} for b in rows]
