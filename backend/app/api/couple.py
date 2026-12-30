from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.auth import me_payload
from app.api.deps import Ctx, audit, current_ctx, current_user
from app.core.config import get_settings
from app.core.db import get_db
from app.models import Category, Couple, User
from app.schemas.schemas import CategoryIn, CoupleCreateIn, CoupleUpdateIn, MeIncomeRefIn
from app.services.couple_service import accept_invitation, create_couple, create_invitation, find_valid_invitation

router = APIRouter(tags=["couple"])


@router.post("/couple", status_code=201)
def create(data: CoupleCreateIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    create_couple(db, user, data.name, data.split_mode, data.income_reference)
    db.commit()
    return me_payload(db, user)


@router.patch("/couple")
def update(data: CoupleUpdateIn, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    c = db.get(Couple, ctx.couple_id)
    changes = data.model_dump(exclude_none=True)
    for k, v in changes.items():
        setattr(c, k, v)
    audit(db, ctx, "couple", c.id, "update", changes)
    db.commit()
    return me_payload(db, ctx.user)


@router.put("/couple/me/income-reference")
def income_reference(data: MeIncomeRefIn, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    ctx.membership.income_reference = data.income_reference
    db.commit()
    return me_payload(db, ctx.user)


@router.post("/couple/invitations", status_code=201)
def invite(ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    inv, token = create_invitation(db, ctx.couple_id, ctx.uid)
    audit(db, ctx, "invitation", inv.id, "create")
    db.commit()
    # O token só existe em texto puro nesta resposta; no banco fica apenas o hash.
    return {"link": f"{get_settings().frontend_url}/convite/{token}", "expires_at": inv.expires_at.isoformat()}


@router.get("/invitations/{token}")
def invitation_info(token: str, db: Session = Depends(get_db)):
    inv = find_valid_invitation(db, token)
    couple = db.get(Couple, inv.couple_id)
    inviter = db.get(User, inv.created_by)
    return {"couple_name": couple.name, "inviter_name": inviter.name, "expires_at": inv.expires_at.isoformat()}


@router.post("/invitations/{token}/accept")
def accept(token: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    inv = find_valid_invitation(db, token)
    accept_invitation(db, inv, user)
    db.commit()
    return me_payload(db, user)


@router.get("/categories")
def categories(ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    rows = db.scalars(select(Category).where(Category.couple_id == ctx.couple_id).order_by(Category.name))
    return [{"id": str(c.id), "name": c.name, "is_default": c.is_default} for c in rows]


@router.post("/categories", status_code=201)
def create_category(data: CategoryIn, ctx: Ctx = Depends(current_ctx), db: Session = Depends(get_db)):
    if db.scalar(select(Category.id).where(Category.couple_id == ctx.couple_id, Category.name == data.name)):
        raise HTTPException(409, "Essa categoria já existe.")
    c = Category(couple_id=ctx.couple_id, name=data.name)
    db.add(c)
    db.commit()
    return {"id": str(c.id), "name": c.name, "is_default": False}
