import uuid
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.api.deps import Ctx, audit, current_ctx, month_bounds, month_param, visible
from app.core.db import get_db
from app.models import (AuditLog, Debt, EducationalContent, EducationalProgress, Expense, FinancialReview, Goal,
                        Income, Notification)
from app.schemas.schemas import AskIn, PurchaseIn, ReviewIn
from app.services import insights
from app.services.ledger import member_names, run_sync
from app.services.serializers import m

router = APIRouter(tags=["insights"])


@router.get("/dashboard")
def dashboard(ym: str = Depends(month_param), scope: str = Query("couple", pattern="^(couple|mine)$"),
              ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    run_sync(db, ctx)
    return insights.dashboard(db, ctx, ym, scope)


@router.get("/reports")
def reports(start: date, end: date, group_by: str = Query("category", pattern="^(category|person|visibility|goal)$"),
            ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    if end < start:
        raise HTTPException(422, "A data final deve ser posterior à inicial.")
    return insights.report(db, ctx, start, end, group_by)


@router.get("/calendar")
def calendar(ym: str = Depends(month_param), ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    s, e = month_bounds(ym)
    ev = []
    for i in db.scalars(select(Income).where(visible(Income, ctx), Income.expected_date >= s, Income.expected_date < e)):
        ev.append({"date": i.expected_date.isoformat(), "type": "income", "title": i.description, "amount": m(i.amount),
                   "status": i.status, "mine": i.owner_id == ctx.uid})
    for x in db.scalars(select(Expense).where(visible(Expense, ctx), Expense.due_date >= s, Expense.due_date < e)):
        ev.append({"date": x.due_date.isoformat(), "type": "expense", "title": x.name, "amount": m(x.amount),
                   "status": x.status, "mine": x.owner_id == ctx.uid})
    for d in db.scalars(select(Debt).where(visible(Debt, ctx), Debt.status == "open", Debt.next_due_date >= s,
                                           Debt.next_due_date < e)):
        ev.append({"date": d.next_due_date.isoformat(), "type": "debt", "title": f"Parcela: {d.description}",
                   "amount": m(d.installment_amount), "status": "pending", "mine": d.owner_id == ctx.uid})
    for g in db.scalars(select(Goal).where(Goal.couple_id == ctx.couple_id, Goal.deadline >= s, Goal.deadline < e)):
        ev.append({"date": g.deadline.isoformat(), "type": "goal", "title": f"Prazo da meta: {g.name}",
                   "amount": m(g.target_amount), "status": "pending", "mine": False})
    return sorted(ev, key=lambda x: x["date"])


# ---- Notificações ----
def _notif(n):
    return {"id": str(n.id), "type": n.type, "title": n.title, "body": n.body, "link": n.link,
            "read": n.read_at is not None, "created_at": n.created_at.isoformat()}


@router.get("/notifications")
def notifications(unread_only: bool = False, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    run_sync(db, ctx)
    q_ = select(Notification).where(Notification.user_id == ctx.uid)
    if unread_only:
        q_ = q_.where(Notification.read_at.is_(None))
    rows = db.scalars(q_.order_by(Notification.created_at.desc()).limit(100)).all()
    unread = len(db.scalars(select(Notification.id).where(Notification.user_id == ctx.uid,
                                                          Notification.read_at.is_(None))).all())
    return {"unread": unread, "items": [_notif(n) for n in rows]}


@router.post("/notifications/read-all")
def read_all(ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    for n in db.scalars(select(Notification).where(Notification.user_id == ctx.uid, Notification.read_at.is_(None))):
        n.read_at = datetime.now(timezone.utc)
    db.commit()
    return {"ok": True}


@router.post("/notifications/{id}/read")
def read_one(id: uuid.UUID, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    n = db.get(Notification, id)
    if not n or n.user_id != ctx.uid:
        raise HTTPException(404, "Notificação não encontrada.")
    n.read_at = n.read_at or datetime.now(timezone.utc)
    db.commit()
    return _notif(n)


# ---- Educação ----
def _lesson(c, p):
    return {"id": str(c.id), "slug": c.slug, "title": c.title, "description": c.description, "body": c.body,
            "minutes": c.minutes, "challenge": c.challenge,
            "completed": bool(p and p.completed_at), "challenge_done": bool(p and p.challenge_done)}


@router.get("/education")
def education(ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    prog = {p.content_id: p for p in db.scalars(select(EducationalProgress).where(EducationalProgress.user_id == ctx.uid))}
    rows = db.scalars(select(EducationalContent).order_by(EducationalContent.position)).all()
    items = [_lesson(c, prog.get(c.id)) for c in rows]
    return {"completed": sum(1 for i in items if i["completed"]), "total": len(items), "items": items}


@router.post("/education/{id}/complete")
def complete(id: uuid.UUID, challenge: bool = False, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    c = db.get(EducationalContent, id)
    if not c:
        raise HTTPException(404, "Aula não encontrada.")
    p = db.scalar(select(EducationalProgress).where(EducationalProgress.user_id == ctx.uid,
                                                    EducationalProgress.content_id == id))
    if not p:
        p = EducationalProgress(user_id=ctx.uid, content_id=id)
        db.add(p)
    if challenge:
        p.challenge_done = True
    else:
        p.completed_at = p.completed_at or datetime.now(timezone.utc)
    db.commit()
    return _lesson(c, p)


# ---- Revisão / fechamento ----
@router.get("/reviews/closing")
def closing(ym: str = Depends(month_param), ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    return insights.closing(db, ctx, ym)


@router.get("/reviews")
def list_reviews(ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    names = member_names(db, ctx)
    rows = db.scalars(select(FinancialReview).where(FinancialReview.couple_id == ctx.couple_id)
                      .order_by(FinancialReview.created_at.desc()))
    return [{"id": str(r.id), "month": r.month, "goals_next_month": r.goals_next_month,
             "attention_points": r.attention_points, "notes": r.notes, "snapshot": r.snapshot,
             "author": names.get(r.created_by, ""), "created_at": r.created_at.isoformat()} for r in rows]


@router.post("/reviews", status_code=201)
def create_review(data: ReviewIn, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    snap = insights.closing(db, ctx, data.month)
    snap.pop("pending_expenses", None)
    r = FinancialReview(couple_id=ctx.couple_id, created_by=ctx.uid, snapshot=snap, **data.model_dump())
    db.add(r)
    db.flush()
    audit(db, ctx, "review", r.id, "create", {"month": r.month})
    db.commit()
    return {"id": str(r.id), "month": r.month}


# ---- Simulador e assistente ----
@router.post("/simulator/purchase")
def purchase(data: PurchaseIn, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    return insights.simulate_purchase(db, ctx, data.price, data.payment, data.installments, data.shared)


@router.post("/assistant/ask")
def ask(data: AskIn, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    return insights.ask(db, ctx, data.question)


# ---- Histórico de alterações ----
@router.get("/audit")
def audit_log(limit: int = Query(50, le=200), ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    names = member_names(db, ctx)
    rows = db.scalars(select(AuditLog).where(
        AuditLog.couple_id == ctx.couple_id,
        or_(AuditLog.visibility == "shared", AuditLog.created_by_user == ctx.uid))
        .order_by(AuditLog.created_at.desc()).limit(limit))
    return [{"id": str(a.id), "entity": a.entity, "action": a.action, "detail": a.detail,
             "user": names.get(a.user_id, ""), "created_at": a.created_at.isoformat()} for a in rows]
