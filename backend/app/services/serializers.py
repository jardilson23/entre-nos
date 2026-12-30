from decimal import Decimal

from app.services.finance import q


def m(x) -> str:
    """Valores monetários saem da API como string decimal exata (ex.: "1234.50")."""
    return str(q(x if x is not None else Decimal(0)))


def user_out(u):
    return {"id": str(u.id), "name": u.name, "email": u.email, "notification_prefs": u.notification_prefs or {}}


def income_out(i, ctx):
    return {"id": str(i.id), "description": i.description, "kind": i.kind, "amount": m(i.amount),
            "expected_date": i.expected_date.isoformat(),
            "received_date": i.received_date.isoformat() if i.received_date else None,
            "status": i.status, "recurrence": i.recurrence, "visibility": i.visibility,
            "owner_id": str(i.owner_id), "mine": i.owner_id == ctx.uid,
            "from_schedule": i.schedule_id is not None}


def expense_out(e, ctx, names):
    return {"id": str(e.id), "name": e.name, "amount": m(e.amount),
            "category_id": str(e.category_id) if e.category_id else None,
            "category": e.category.name if e.category else None,
            "due_date": e.due_date.isoformat(), "paid_date": e.paid_date.isoformat() if e.paid_date else None,
            "payment_method": e.payment_method, "recurrence": e.recurrence, "status": e.status,
            "notes": e.notes, "visibility": e.visibility, "split_mode": e.split_mode,
            "owner_id": str(e.owner_id), "owner_name": names.get(e.owner_id, ""), "mine": e.owner_id == ctx.uid,
            "splits": [{"user_id": str(s.user_id), "name": names.get(s.user_id, ""), "amount": m(s.amount)}
                       for s in e.splits],
            "from_recurring": e.recurring_id is not None}


def debt_out(d, ctx, names):
    return {"id": str(d.id), "description": d.description, "creditor": d.creditor, "purpose": d.purpose,
            "original_amount": m(d.original_amount), "balance": m(d.balance),
            "installments_total": d.installments_total, "installments_paid": d.installments_paid,
            "installments_remaining": d.installments_total - d.installments_paid,
            "installment_amount": m(d.installment_amount), "interest_rate_monthly": str(d.interest_rate_monthly),
            "next_due_date": d.next_due_date.isoformat() if d.next_due_date else None, "status": d.status,
            "visibility": d.visibility, "owner_id": str(d.owner_id), "owner_name": names.get(d.owner_id, ""),
            "mine": d.owner_id == ctx.uid,
            "payments": [{"id": str(p.id), "amount": m(p.amount), "paid_on": p.paid_on.isoformat(),
                          "paid_by": names.get(p.paid_by, "")} for p in d.payments]}
