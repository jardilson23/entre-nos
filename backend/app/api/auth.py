from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import current_user, notify
from app.core.config import get_settings
from app.core import ratelimit
from app.core.db import get_db
from app.core.security import (create_access_token, hash_password, hash_token, new_token, verify_password)
from app.models import Couple, CoupleMembership, PasswordResetToken, User
from app.schemas.schemas import ForgotIn, LoginIn, PrefsIn, RegisterIn, ResetIn
from app.services.couple_service import accept_invitation, find_valid_invitation
from app.services.serializers import user_out

router = APIRouter(prefix="/auth", tags=["auth"])


def me_payload(db: Session, user: User) -> dict:
    mem = db.scalar(select(CoupleMembership).where(CoupleMembership.user_id == user.id))
    couple = None
    if mem:
        c = db.get(Couple, mem.couple_id)
        members = db.scalars(select(CoupleMembership).where(CoupleMembership.couple_id == c.id)).all()
        couple = {"id": str(c.id), "name": c.name, "split_mode": c.split_mode,
                  "members": [{"id": str(x.user_id), "name": x.user.name, "role": x.role,
                               "is_me": x.user_id == user.id} for x in members]}
    return {**user_out(user), "couple": couple,
            "my_income_reference": str(mem.income_reference) if mem else None}


@router.post("/register", status_code=201)
def register(data: RegisterIn, db: Session = Depends(get_db)):
    if not get_settings().allow_registration and not data.invite_token:
        raise HTTPException(403, "Novos cadastros estão fechados. Peça um convite à pessoa do espaço.")
    email = data.email.lower()
    inv = find_valid_invitation(db, data.invite_token) if data.invite_token else None
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(409, "Já existe uma conta com este e-mail.")
    user = User(name=data.name, email=email, password_hash=hash_password(data.password),
                accepted_terms_at=datetime.now(timezone.utc), notification_prefs={})
    db.add(user)
    db.flush()
    if inv:
        accept_invitation(db, inv, user)
        inviter = db.get(User, inv.created_by)
        notify(db, inviter, inv.couple_id, "invite_accepted", "Convite aceito",
               f"{user.name} entrou no espaço de vocês.", dedupe_key=f"invite:{inv.id}")
    db.commit()
    return {"access_token": create_access_token(str(user.id)), "token_type": "bearer"}


@router.post("/login")
def login(data: LoginIn, request: Request, db: Session = Depends(get_db)):
    key = f"{request.client.host if request.client else '?'}:{data.email.lower()}"
    if ratelimit.is_blocked(key):
        raise HTTPException(429, "Muitas tentativas. Aguarde alguns minutos e tente de novo.")
    user = db.scalar(select(User).where(User.email == data.email.lower()))
    if not user or not verify_password(data.password, user.password_hash):
        ratelimit.register_failure(key)
        raise HTTPException(401, "E-mail ou senha incorretos.")
    ratelimit.clear(key)
    return {"access_token": create_access_token(str(user.id)), "token_type": "bearer"}


@router.get("/me")
def me(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return me_payload(db, user)


@router.put("/me/notification-preferences")
def set_prefs(data: PrefsIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    user.notification_prefs = {**(user.notification_prefs or {}), **data.prefs}
    db.commit()
    return user_out(user)


@router.post("/forgot-password")
def forgot(data: ForgotIn, db: Session = Depends(get_db)):
    """Sem serviço de e-mail na v1: o link só é devolvido quando EXPOSE_RESET_LINK=true (desenvolvimento).
    A resposta é sempre a mesma para não revelar quais e-mails existem."""
    s = get_settings()
    user = db.scalar(select(User).where(User.email == data.email.lower()))
    out = {"message": "Se o e-mail estiver cadastrado, o link de recuperação foi gerado."}
    if user:
        token = new_token()
        db.add(PasswordResetToken(user_id=user.id, token_hash=hash_token(token),
                                  expires_at=datetime.now(timezone.utc) + timedelta(minutes=s.reset_ttl_minutes)))
        db.commit()
        if s.expose_reset_link:
            out["dev_reset_link"] = f"{s.frontend_url}/redefinir-senha?token={token}"
    return out


@router.post("/reset-password")
def reset(data: ResetIn, db: Session = Depends(get_db)):
    rt = db.scalar(select(PasswordResetToken).where(PasswordResetToken.token_hash == hash_token(data.token)))
    if not rt or rt.used_at or rt.expires_at < datetime.now(timezone.utc):
        raise HTTPException(400, "Link inválido ou expirado.")
    user = db.get(User, rt.user_id)
    user.password_hash = hash_password(data.password)
    rt.used_at = datetime.now(timezone.utc)
    db.commit()
    return {"message": "Senha redefinida. Entre com a nova senha."}
