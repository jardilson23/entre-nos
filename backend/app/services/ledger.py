"""Serviços financeiros que dependem do banco (divisão, acerto, sincronização idempotente)."""
from datetime import date
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import Ctx, last_day_clamp, month_bounds, notify, visible
from app.models import (Couple, CoupleMembership, Expense, ExpenseSplit, Goal, GoalContribution, Income,
                        MonthlyBudget, SalarySchedule, User)
from app.services.finance import ZERO, compute_split, goal_progress, q, settlement


def member_names(db: Session, ctx: Ctx) -> dict:
    rows = db.execute(select(User.id, User.name).where(User.id.in_(ctx.member_ids))).all()
    return {r[0]: r[1] for r in rows}


def income_refs(db: Session, couple_id) -> dict:
    rows = db.execute(select(CoupleMembership.user_id, CoupleMembership.income_reference)
                      .where(CoupleMembership.couple_id == couple_id)).all()
    return {str(r[0]): Decimal(r[1]) for r in rows}


def build_splits(db: Session, ctx: Ctx, amount: Decimal, mode: str, custom: dict | None) -> dict[str, Decimal]:
    ids = [str(i) for i in ctx.member_ids]
    custom_s = {str(k): v for k, v in (custom or {}).items()}
    if mode == "custom" and any(k not in ids for k in custom_s):
        raise HTTPException(422, "A divisão personalizada contém alguém que não é do espaço.")
    try:
        return compute_split(amount, mode, ids, income_refs(db, ctx.couple_id), custom_s)
    except ValueError as e:
        raise HTTPException(422, str(e))


def replace_splits(expense: Expense, parts: dict[str, Decimal]):
    expense.splits.clear()
    for uid, amt in parts.items():
        import uuid
        expense.splits.append(ExpenseSplit(user_id=uuid.UUID(uid), amount=amt))


def month_settlement(db: Session, ctx: Ctx, ym: str) -> dict:
    """Só entram despesas COMPARTILHADAS e PAGAS no mês (pendente não é pago)."""
    start, end = month_bounds(ym)
    exps = db.scalars(select(Expense).where(
        Expense.couple_id == ctx.couple_id, Expense.visibility == "shared", Expense.status == "paid",
        Expense.paid_date >= start, Expense.paid_date < end)).all()
    paid: dict[str, Decimal] = {}
    owed: dict[str, Decimal] = {}
    for e in exps:
        paid[str(e.owner_id)] = paid.get(str(e.owner_id), ZERO) + e.amount
        for s in e.splits:
            owed[str(s.user_id)] = owed.get(str(s.user_id), ZERO) + s.amount
    for uid in ctx.member_ids:
        paid.setdefault(str(uid), ZERO)
        owed.setdefault(str(uid), ZERO)
    return settlement(paid, owed)


def goal_accumulated(db: Session, goal_id) -> Decimal:
    return Decimal(db.scalar(select(func.coalesce(func.sum(GoalContribution.amount), 0))
                             .where(GoalContribution.goal_id == goal_id)))


def ensure_month_salaries(db: Session, ctx: Ctx, today: date | None = None) -> int:
    """Gera (uma única vez por mês) a receita PREVISTA de cada salário recorrente.
    Nunca marca como recebida: o usuário precisa confirmar."""
    today = today or date.today()
    ym = today.strftime("%Y-%m")
    created = 0
    for sch in db.scalars(select(SalarySchedule).where(SalarySchedule.couple_id == ctx.couple_id,
                                                       SalarySchedule.active.is_(True))):
        exists = db.scalar(select(Income.id).where(Income.schedule_id == sch.id, Income.schedule_month == ym))
        if exists:
            continue
        db.add(Income(couple_id=ctx.couple_id, owner_id=sch.user_id, description=sch.description, kind="salary",
                      amount=sch.amount, expected_date=last_day_clamp(today.year, today.month, sch.day_of_month),
                      status="expected", recurrence="monthly", visibility=sch.visibility, schedule_id=sch.id,
                      schedule_month=ym))
        created += 1
    db.flush()
    return created


def run_sync(db: Session, ctx: Ctx, today: date | None = None) -> None:
    """Gera lembretes e lançamentos previstos. Idempotente (dedupe_key + unique constraints)."""
    today = today or date.today()
    ym = today.strftime("%Y-%m")
    ensure_month_salaries(db, ctx, today)
    user, cid = ctx.user, ctx.couple_id
    for inc in db.scalars(select(Income).where(Income.couple_id == cid, Income.owner_id == ctx.uid,
                                               Income.status == "expected", Income.expected_date <= today)):
        if inc.expected_date == today:
            title, body = "Salário previsto para hoje", "Seu salário está previsto para hoje. Deseja confirmar o recebimento e atualizar seu planejamento?"
        else:
            title, body = "Recebimento aguardando confirmação", f"{inc.description} estava previsto para {inc.expected_date:%d/%m}. Já recebeu?"
        notify(db, user, cid, "salary_due", title, body, f"salary:{inc.id}", "/receitas")
    for e in db.scalars(select(Expense).where(visible(Expense, ctx), Expense.status == "pending")):
        days = (e.due_date - today).days
        if days < 0:
            notify(db, user, cid, "bill_overdue", f"Conta atrasada: {e.name}",
                   f"Venceu em {e.due_date:%d/%m}.", f"overdue:{e.id}", "/despesas")
        elif days <= 3:
            notify(db, user, cid, "bill_due_soon", f"Conta perto do vencimento: {e.name}",
                   f"Vence em {e.due_date:%d/%m}.", f"due:{e.id}", "/despesas")
    for g in db.scalars(select(Goal).where(Goal.couple_id == cid)):
        acc = goal_accumulated(db, g.id)
        if goal_progress(g.target_amount, acc)["reached"]:
            notify(db, user, cid, "goal_reached", f"Meta atingida: {g.name}", "Vocês chegaram lá!",
                   f"goal_reached:{g.id}", "/metas")
        elif g.deadline and g.deadline < today:
            notify(db, user, cid, "goal_late", f"Meta atrasada: {g.name}",
                   f"O prazo era {g.deadline:%d/%m/%Y}.", f"goal_late:{g.id}", "/metas")
    b = db.scalar(select(MonthlyBudget).where(MonthlyBudget.couple_id == cid, MonthlyBudget.month == ym))
    if b:
        if b.status == "awaiting_approval" and str(ctx.uid) not in (b.approvals or []):
            notify(db, user, cid, "budget_approval", "Planejamento aguardando aprovação",
                   f"O planejamento de {ym} espera a sua revisão.", f"approval:{b.id}:{b.updated_at.isoformat()}",
                   "/planejamento")
        house = next((a.amount for a in b.allocations if a.bucket == "house"), ZERO)
        start, end = month_bounds(ym)
        spent = Decimal(db.scalar(select(func.coalesce(func.sum(Expense.amount), 0)).where(
            Expense.couple_id == cid, Expense.visibility == "shared", Expense.status == "paid",
            Expense.paid_date >= start, Expense.paid_date < end)))
        if house > 0 and spent > house:
            notify(db, user, cid, "budget_exceeded", "Orçamento da casa ultrapassado",
                   f"Gastos compartilhados pagos superam o planejado para {ym}.", f"budget:{b.id}", "/planejamento")
    prev = date(today.year - (today.month == 1), (today.month - 2) % 12 + 1, 1).strftime("%Y-%m")
    notify(db, user, cid, "review_available", "Revisão mensal disponível",
           f"Que tal revisar {prev} juntos?", f"review:{prev}", "/revisao")
    db.commit()
