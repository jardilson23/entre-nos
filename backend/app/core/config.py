from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=(".env", "../.env"), extra="ignore")

    environment: str = "development"  # development | production

    database_url: str = "postgresql+psycopg://entrenos:entrenos_dev@localhost:5432/entrenos"
    secret_key: str = "troque-esta-chave-em-producao"
    access_token_minutes: int = 60 * 12
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    frontend_url: str = "http://localhost:5173"
    invite_ttl_hours: int = 72
    reset_ttl_minutes: int = 30
    # Depois que você e sua parceira criarem as contas, defina false para fechar novos cadastros
    # (convites continuam valendo).
    allow_registration: bool = True
    # Sem serviço de e-mail na v1: em desenvolvimento o link de recuperação é devolvido pela API.
    expose_reset_link: bool = True

    @field_validator("database_url")
    @classmethod
    def _normalize_db_url(cls, v: str) -> str:
        """Provedores (Neon, Render, Supabase) entregam postgres:// ou postgresql://; o driver é o psycopg 3."""
        for prefix in ("postgres://", "postgresql://"):
            if v.startswith(prefix):
                return "postgresql+psycopg://" + v[len(prefix):]
        return v

    def assert_safe_for_production(self) -> None:
        """Em produção o app se recusa a subir com configuração insegura."""
        if self.environment != "production":
            return
        problems = []
        if self.secret_key == "troque-esta-chave-em-producao" or len(self.secret_key) < 32:
            problems.append("SECRET_KEY precisa ser uma chave própria com 32+ caracteres")
        if self.expose_reset_link:
            problems.append("EXPOSE_RESET_LINK deve ser false")
        if not self.frontend_url.startswith("https://"):
            problems.append("FRONTEND_URL deve usar https://")
        if any(o.startswith("http://") for o in self.cors_list):
            problems.append("CORS_ORIGINS deve conter apenas origens https://")
        if problems:
            raise RuntimeError("Configuração insegura para produção: " + "; ".join(problems))

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
