import pytest

from app.admin import reset_password
from app.core.config import Settings
from app.core.db import SessionLocal
from app.tests.conftest import register

API = "/api/v1"


def test_login_bloqueia_apos_tentativas_erradas_e_nao_afeta_outro_usuario(client):
    register(client, "José", "a@x.com")
    for _ in range(5):
        assert client.post(f"{API}/auth/login", json={"email": "a@x.com", "password": "errada123"}).status_code == 401
    assert client.post(f"{API}/auth/login", json={"email": "a@x.com", "password": "senha1234"}).status_code == 429
    register(client, "Ana", "b@x.com")
    assert client.post(f"{API}/auth/login", json={"email": "b@x.com", "password": "senha1234"}).status_code == 200


def test_login_correto_zera_o_contador(client):
    register(client, "José", "a@x.com")
    for _ in range(3):
        client.post(f"{API}/auth/login", json={"email": "a@x.com", "password": "errada123"})
    assert client.post(f"{API}/auth/login", json={"email": "a@x.com", "password": "senha1234"}).status_code == 200
    for _ in range(4):
        assert client.post(f"{API}/auth/login", json={"email": "a@x.com", "password": "errada123"}).status_code == 401


def test_producao_recusa_configuracao_insegura():
    with pytest.raises(RuntimeError) as e:
        Settings(environment="production", expose_reset_link=True, frontend_url="http://x.com").assert_safe_for_production()
    msg = str(e.value)
    assert "SECRET_KEY" in msg and "EXPOSE_RESET_LINK" in msg and "https" in msg


def test_producao_aceita_configuracao_segura():
    Settings(environment="production", secret_key="x" * 48, expose_reset_link=False, frontend_url="https://app.exemplo.com.br",
             cors_origins="https://app.exemplo.com.br").assert_safe_for_production()


def test_url_do_banco_de_provedores_e_normalizada():
    assert Settings(database_url="postgres://u:p@h/db?sslmode=require").database_url.startswith("postgresql+psycopg://u:p@h/db")
    assert Settings(database_url="postgresql://u:p@h/db").database_url.startswith("postgresql+psycopg://")
    assert Settings(database_url="postgresql+psycopg://u:p@h/db").database_url == "postgresql+psycopg://u:p@h/db"


def test_cadastro_fechado_bloqueia_publico_mas_aceita_convite(client, monkeypatch):
    h = register(client, "José", "a@x.com")
    client.post(f"{API}/couple", json={"name": "Nosso espaço"}, headers=h)
    token = client.post(f"{API}/couple/invitations", headers=h).json()["link"].rsplit("/", 1)[1]
    monkeypatch.setenv("ALLOW_REGISTRATION", "false")
    from app.core.config import get_settings
    get_settings.cache_clear()
    try:
        body = {"name": "Estranho", "email": "z@x.com", "password": "senha1234", "password_confirm": "senha1234", "accept_terms": True}
        assert client.post(f"{API}/auth/register", json=body).status_code == 403
        ok = client.post(f"{API}/auth/register", json={**body, "name": "Ana", "email": "b@x.com", "invite_token": token})
        assert ok.status_code == 201
    finally:
        monkeypatch.delenv("ALLOW_REGISTRATION")
        get_settings.cache_clear()


def test_admin_redefine_senha(client):
    register(client, "José", "a@x.com")
    with SessionLocal() as db:
        assert reset_password(db, "A@x.com", "novasenha9") is True
        assert reset_password(db, "nao@x.com", "novasenha9") is False
        with pytest.raises(ValueError):
            reset_password(db, "a@x.com", "curta")
    assert client.post(f"{API}/auth/login", json={"email": "a@x.com", "password": "novasenha9"}).status_code == 200
