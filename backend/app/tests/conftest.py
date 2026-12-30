import os

os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://entrenos:entrenos_dev@localhost:5432/entrenos_test")
os.environ["EXPOSE_RESET_LINK"] = "true"

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

import app.models  # noqa: F401
from app.core.db import Base, engine, SessionLocal
from app.main import app, seed_education


@pytest.fixture(scope="session", autouse=True)
def _schema():
    assert "test" in str(engine.url.database), "Os testes só podem rodar em um banco de teste."
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    yield


@pytest.fixture(autouse=True)
def _clean():
    from app.core import ratelimit
    ratelimit.reset_all()
    with engine.begin() as c:
        tables = ", ".join(f'"{t.name}"' for t in Base.metadata.sorted_tables)
        c.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))
    with SessionLocal() as db:
        seed_education(db)
    yield


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


def register(client, name, email, password="senha1234", invite=None):
    body = {"name": name, "email": email, "password": password, "password_confirm": password, "accept_terms": True}
    if invite:
        body["invite_token"] = invite
    r = client.post("/api/v1/auth/register", json=body)
    assert r.status_code == 201, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


@pytest.fixture
def couple(client):
    """Casal pronto: A (dono, renda 4000) e B (convidada, renda 2000)."""
    ha = register(client, "José", "a@x.com")
    assert client.post("/api/v1/couple", json={"name": "Nosso espaço", "split_mode": "proportional",
                                               "income_reference": "4000"}, headers=ha).status_code == 201
    link = client.post("/api/v1/couple/invitations", headers=ha).json()["link"]
    token = link.rsplit("/", 1)[1]
    hb = register(client, "Ana", "b@x.com", invite=token)
    assert client.put("/api/v1/couple/me/income-reference", json={"income_reference": "2000"}, headers=hb).status_code == 200
    me_a = client.get("/api/v1/auth/me", headers=ha).json()
    me_b = client.get("/api/v1/auth/me", headers=hb).json()
    return {"a": ha, "b": hb, "a_id": me_a["id"], "b_id": me_b["id"], "token": token}
