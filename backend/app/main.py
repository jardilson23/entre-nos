import logging

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import select

from app.api import auth, couple, insights, planning, transactions
from app.core.config import get_settings
from app.core.db import SessionLocal
from app.models import EducationalContent
from app.services.education_data import LESSONS

logger = logging.getLogger("entrenos")


def seed_education(db) -> None:
    """Conteúdo educacional de referência (não são dados de demonstração). Idempotente."""
    existing = {c.slug for c in db.scalars(select(EducationalContent))}
    for pos, (slug, title, desc, minutes, body, challenge) in enumerate(LESSONS):
        if slug not in existing:
            db.add(EducationalContent(slug=slug, title=title, description=desc, minutes=minutes, body=body,
                                      challenge=challenge, position=pos))
    db.commit()


def create_app() -> FastAPI:
    settings = get_settings()
    settings.assert_safe_for_production()
    prod = settings.environment == "production"
    app = FastAPI(title="Entre Nós API", version="1.0.0", description="Gestão financeira para casais.",
                  docs_url=None if prod else "/docs", redoc_url=None, openapi_url=None if prod else "/openapi.json")
    app.add_middleware(CORSMiddleware, allow_origins=get_settings().cors_list, allow_credentials=True,
                       allow_methods=["*"], allow_headers=["*"])
    for r in (auth.router, couple.router, transactions.router, planning.router, insights.router):
        app.include_router(r, prefix="/api/v1")

    @app.on_event("startup")
    def _startup():
        with SessionLocal() as db:
            seed_education(db)

    @app.get("/api/health")
    def health():
        return {"status": "ok"}

    @app.exception_handler(Exception)
    async def unhandled(request: Request, exc: Exception):
        logger.exception("Erro não tratado em %s %s", request.method, request.url.path)  # sem corpo/dados sensíveis
        return JSONResponse({"detail": "Erro interno. Tente novamente."}, status_code=500)

    return app


app = create_app()
