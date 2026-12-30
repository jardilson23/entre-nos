"""Dados FICTÍCIOS de demonstração. Execução manual: python -m app.seed [--reset]
Nunca roda automaticamente e nunca toca em contas reais (só usa e-mails @entrenos.demo)."""
import sys
from datetime import date, timedelta
from decimal import Decimal as D

from sqlalchemy import delete, select

from app.api.deps import Ctx, last_day_clamp
from app.core.db import SessionLocal
from app.core.security import hash_password
from app.main import seed_education
from app.models import (Couple, CoupleMembership, Debt, DebtPayment, Expense, Goal, GoalContribution, Income, SalarySchedule,
                        User, Category, RecurringTransaction)
from app.services.couple_service import create_couple
from app.services.ledger import build_splits, replace_splits

DEMO_PASSWORD = "demo12345"
EMAILS = ("jose@entrenos.demo", "ana@entrenos.demo")


def reset(db):
    users = db.scalars(select(User).where(User.email.in_(EMAILS))).all()
    for u in users:
        mem = db.scalar(select(CoupleMembership).where(CoupleMembership.user_id == u.id))
        if mem:
            c = db.get(Couple, mem.couple_id)
            if c and c.name.startswith("[DEMO]"):
                for tbl in (Debt, Goal, Expense, Income, SalarySchedule, RecurringTransaction):
                    db.execute(delete(tbl).where(tbl.couple_id == c.id))
                db.execute(delete(CoupleMembership).where(CoupleMembership.couple_id == c.id))
                db.execute(delete(Category).where(Category.couple_id == c.id))
                db.flush()
                db.execute(delete(Couple).where(Couple.id == c.id))
    db.flush()
    for u in users:
        db.delete(u)
    db.commit()


def run():
    with SessionLocal() as db:
        seed_education(db)
        if "--reset" in sys.argv:
            reset(db)
        if db.scalar(select(User.id).where(User.email.in_(EMAILS))):
            print("Dados de demonstração já existem. Use --reset para recriar.")
            return
        a = User(name="José (demo)", email=EMAILS[0], password_hash=hash_password(DEMO_PASSWORD), notification_prefs={})
        b = User(name="Ana (demo)", email=EMAILS[1], password_hash=hash_password(DEMO_PASSWORD), notification_prefs={})
        db.add_all([a, b])
        db.flush()
        couple = create_couple(db, a, "[DEMO] Nosso espaço", "proportional", D("4000"))
        db.add(CoupleMembership(couple_id=couple.id, user_id=b.id, role="member", income_reference=D("2000")))
        db.flush()
        mem = db.scalar(select(CoupleMembership).where(CoupleMembership.user_id == a.id))
        ctx = Ctx(user=a, couple_id=couple.id, membership=mem, member_ids=[a.id, b.id])
        cats = {c.name: c.id for c in db.scalars(select(Category).where(Category.couple_id == couple.id))}
        today = date.today()

        def add_salary(u, amount, day):
            db.add(SalarySchedule(couple_id=couple.id, user_id=u.id, amount=D(amount), day_of_month=day, visibility="shared"))
        add_salary(a, "4000", 5)
        add_salary(b, "2000", 10)
        # histórico: salários recebidos nos 2 meses anteriores
        for k in (2, 1):
            y, mo = today.year, today.month - k
            while mo < 1:
                mo, y = mo + 12, y - 1
            for u, amt, day in ((a, "4000", 5), (b, "2000", 10)):
                d = last_day_clamp(y, mo, day)
                db.add(Income(couple_id=couple.id, owner_id=u.id, description="Salário", kind="salary", amount=D(amt),
                              expected_date=d, received_date=d, status="received", visibility="shared"))

        def expense(name, amount, cat, due_offset, paid, payer, mode="proportional", month_shift=0):
            y, mo = today.year, today.month - month_shift
            while mo < 1:
                mo, y = mo + 12, y - 1
            due = last_day_clamp(y, mo, min(28, max(1, (today + timedelta(days=due_offset)).day)))
            e = Expense(couple_id=couple.id, owner_id=payer.id, name=name, amount=D(amount), category_id=cats[cat],
                        due_date=due, status="paid" if paid else "pending", paid_date=due if paid else None,
                        visibility="shared", split_mode=mode, payment_method="Pix")
            replace_splits(e, build_splits(db, ctx, e.amount, mode, None))
            db.add(e)
        for shift in (2, 1):
            expense("Aluguel", "1200", "Moradia", 0, True, a, month_shift=shift)
            expense("Mercado", "650", "Supermercado", 0, True, b, month_shift=shift)
            expense("Energia", "180", "Energia", 0, True, a, month_shift=shift)
        expense("Aluguel", "1200", "Moradia", 7, False, a)
        expense("Mercado", "500", "Supermercado", -2, True, b)
        expense("Internet", "120", "Internet", 4, False, a)
        expense("Energia", "280", "Energia", 2, False, b)
        db.add(Expense(couple_id=couple.id, owner_id=a.id, name="Academia", amount=D("99.90"), category_id=cats["Saúde"],
                       due_date=today + timedelta(days=5), visibility="private", split_mode="equal"))
        # metas (valores reservados virtualmente)
        for name, kind, target, acc, monthly, months in (("Reserva de emergência", "emergency", "12000", "3000", "500", 18),
                                                          ("Viagem dos sonhos", "travel", "6000", "2400", "600", 6)):
            g = Goal(couple_id=couple.id, created_by=a.id, name=name, kind=kind, target_amount=D(target),
                     monthly_contribution=D(monthly), deadline=today + timedelta(days=30 * months))
            db.add(g)
            db.flush()
            half = D(acc) / 2
            db.add_all([GoalContribution(goal_id=g.id, user_id=a.id, amount=half, contributed_on=today - timedelta(days=20)),
                        GoalContribution(goal_id=g.id, user_id=b.id, amount=D(acc) - half, contributed_on=today - timedelta(days=10))])
        d = Debt(couple_id=couple.id, owner_id=a.id, description="Sofá da sala", creditor="Loja Demo", purpose="house",
                 original_amount=D("2400"), balance=D("1600"), installments_total=12, installments_paid=4,
                 installment_amount=D("200"), interest_rate_monthly=D("2.5"), next_due_date=today + timedelta(days=9),
                 visibility="shared")
        d.payments.append(DebtPayment(paid_by=a.id, amount=D("200"), paid_on=today - timedelta(days=20)))
        db.add(d)
        db.commit()
        print("Dados de DEMONSTRAÇÃO criados.")
        print(f"  {EMAILS[0]}  /  {EMAILS[1]}   senha: {DEMO_PASSWORD}")


if __name__ == "__main__":
    run()
