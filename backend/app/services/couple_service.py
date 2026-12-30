import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import hash_token, new_token
from app.models import Category, Couple, CoupleInvitation, CoupleMembership, User

DEFAULT_CATEGORIES = ["Moradia", "Água", "Energia", "Internet", "Alimentação", "Supermercado", "Transporte",
                      "Saúde", "Lazer", "Educação", "Assinaturas", "Viagens", "Compras", "Outros"]


def create_couple(db: Session, user: User, name: str, split_mode: str, income_ref: Decimal) -> Couple:
    if db.scalar(select(CoupleMembership.id).where(CoupleMembership.user_id == user.id)):
        raise HTTPException(409, "Você já faz parte de um espaço.")
    couple = Couple(name=name, split_mode=split_mode, created_by=user.id)
    db.add(couple)
    db.flush()
    db.add(CoupleMembership(couple_id=couple.id, user_id=user.id, role="owner", income_reference=income_ref))
    db.add_all(Category(couple_id=couple.id, name=n, is_default=True) for n in DEFAULT_CATEGORIES)
    db.flush()
    return couple


def create_invitation(db: Session, couple_id, user_id) -> tuple[CoupleInvitation, str]:
    members = db.scalars(select(CoupleMembership).where(CoupleMembership.couple_id == couple_id)).all()
    if len(members) >= 2:
        raise HTTPException(409, "O espaço já tem dois integrantes.")
    # só um convite ativo por vez: revoga os anteriores
    for inv in db.scalars(select(CoupleInvitation).where(
            CoupleInvitation.couple_id == couple_id, CoupleInvitation.used_at.is_(None),
            CoupleInvitation.revoked.is_(False))):
        inv.revoked = True
    token = new_token()
    inv = CoupleInvitation(couple_id=couple_id, token_hash=hash_token(token), created_by=user_id,
                           expires_at=datetime.now(timezone.utc) + timedelta(hours=get_settings().invite_ttl_hours))
    db.add(inv)
    db.flush()
    return inv, token


def find_valid_invitation(db: Session, token: str) -> CoupleInvitation:
    inv = db.scalar(select(CoupleInvitation).where(CoupleInvitation.token_hash == hash_token(token)))
    if not inv or inv.revoked:
        raise HTTPException(404, "Convite inválido.")
    if inv.used_at is not None:
        raise HTTPException(410, "Este convite já foi utilizado.")
    if inv.expires_at < datetime.now(timezone.utc):
        raise HTTPException(410, "Este convite expirou. Peça um novo link.")
    return inv


def accept_invitation(db: Session, inv: CoupleInvitation, user: User) -> CoupleMembership:
    if db.scalar(select(CoupleMembership.id).where(CoupleMembership.user_id == user.id)):
        raise HTTPException(409, "Você já faz parte de um espaço.")
    count = len(db.scalars(select(CoupleMembership.id).where(CoupleMembership.couple_id == inv.couple_id)).all())
    if count >= 2:
        raise HTTPException(409, "O espaço já tem dois integrantes.")
    # marcação atômica de uso único
    updated = db.execute(
        CoupleInvitation.__table__.update()
        .where(CoupleInvitation.id == inv.id, CoupleInvitation.used_at.is_(None))
        .values(used_at=datetime.now(timezone.utc), used_by=user.id)).rowcount
    if not updated:
        raise HTTPException(410, "Este convite já foi utilizado.")
    mem = CoupleMembership(couple_id=inv.couple_id, user_id=user.id, role="member")
    db.add(mem)
    db.flush()
    return mem
