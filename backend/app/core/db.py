from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.core.config import get_settings

# prepare_threshold=None: compatível com poolers (PgBouncer). pool_recycle: bancos serverless suspendem
# conexões ociosas (ex.: Neon após 5 min), então renovamos conexões antigas.
engine = create_engine(get_settings().database_url, pool_pre_ping=True, pool_recycle=240,
                       connect_args={"prepare_threshold": None})
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
