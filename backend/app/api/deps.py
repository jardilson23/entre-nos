import re
import uuid
from dataclasses import dataclass
from datetime import date

from fastapi import Depends, HTTPException, Query, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.security import decode_access_token
from app.models import AuditLog, CoupleMembership, Notification, User

oauth2 = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login", auto_error=False)

NOTIF_CATEGORY = {
    "salary_due": "salary", "salary_confirmed": "salary", "bill_due_soon": "bills", "bill_overdue": "bills",
    "goal_late": "goals", "goal_reached": "goals", "budget_exceeded": "budget", "budget_approval": "budget",
    "review_available": "budget", "shared_expense": "partner", "invite_accepted": "partner",
}


@dataclass
class Ctx:
    user: User
    couple_id: uuid.UUID
    membership: CoupleMembership
    member_ids: list[uuid.UUID]

    @property
    def uid(self):
        return self.user.id


def current_user(token: str | None = Depends(oauth2), db: Session = Depends(get_db)) -> User:
    uid = decode_access_token(token) if token else None
    user = db.get(User, uuid.UUID(uid)) if uid else None
    if not user:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sessão inválida ou expirada.",
                            headers={"WWW-Authenticate": "Bearer"})
    return user


def current_ctx(user: User = Depends(current_user), db: Session = Depends(get_db)) -> Ctx:
    m = db.scalar(select(CoupleMembership).where(CoupleMembership.user_id == user.id))
    if not m:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Crie ou entre em um espaço do casal primeiro.")
    ids = list(db.scalars(select(CoupleMembership.user_id).where(CoupleMembership.couple_id == m.couple_id)))
    return Ctx(user=user, couple_id=m.couple_id, membership=m, member_ids=ids)


def visible(model, ctx: Ctx):
    """Filtro de privacidade aplicado no backend: do casal E (compartilhado OU do próprio usuário)."""
    return and_(model.couple_id == ctx.couple_id,
                or_(model.visibility == "shared", model.owner_id == ctx.uid))


def can_see(obj, ctx: Ctx) -> bool:
    return obj.couple_id == ctx.couple_id and (obj.visibility == "shared" or obj.owner_id == ctx.uid)


def month_param(month: str | None = Query(default=None, pattern=r"^\d{4}-(0[1-9]|1[0-2])$")) -> str:
    return month or date.today().strftime("%Y-%m")


def month_bounds(ym: str) -> tuple[date, date]:
    y, m = map(int, ym.split("-"))
    start = date(y, m, 1)
    end = date(y + (m == 12), (m % 12) + 1, 1)
    return start, end


def audit(db: Session, ctx: Ctx, entity: str, entity_id, action: str, detail: dict | None = None,
          visibility: str = "shared"):
    db.add(AuditLog(couple_id=ctx.couple_id, user_id=ctx.uid, entity=entity, entity_id=str(entity_id),
                    action=action, detail=detail or {}, visibility=visibility, created_by_user=ctx.uid))


def notify(db: Session, user: User, couple_id, type_: str, title: str, body: str, dedupe_key: str | None = None,
           link: str | None = None) -> bool:
    """Notificação interna. Respeita preferências e é idempotente via dedupe_key."""
    cat = NOTIF_CATEGORY.get(type_, "other")
    if (user.notification_prefs or {}).get(cat) is False:
        return False
    if dedupe_key and db.scalar(select(Notification.id).where(Notification.user_id == user.id,
                                                              Notification.dedupe_key == dedupe_key)):
        return False
    db.add(Notification(user_id=user.id, couple_id=couple_id, type=type_, title=title, body=body,
                        dedupe_key=dedupe_key, link=link))
    db.flush()
    return True


def last_day_clamp(year: int, month: int, day: int) -> date:
    import calendar
    return date(year, month, min(day, calendar.monthrange(year, month)[1]))
