from datetime import date, timedelta

from app.tests.conftest import register

API = "/api/v1"


def today():
    return date.today().isoformat()


# ---------- Autenticação ----------
def test_cadastro_login_e_me(client):
    h = register(client, "José", "jose@x.com")
    assert client.get(f"{API}/auth/me", headers=h).json()["couple"] is None
    ok = client.post(f"{API}/auth/login", json={"email": "jose@x.com", "password": "senha1234"})
    assert ok.status_code == 200 and "access_token" in ok.json()
    assert client.post(f"{API}/auth/login", json={"email": "jose@x.com", "password": "errada123"}).status_code == 401


def test_cadastro_valida_senha_e_termos(client):
    base = {"name": "A B", "email": "a@x.com", "password": "senha1234", "password_confirm": "senha1234", "accept_terms": True}
    assert client.post(f"{API}/auth/register", json={**base, "password": "curta", "password_confirm": "curta"}).status_code == 422
    assert client.post(f"{API}/auth/register", json={**base, "password_confirm": "outra1234"}).status_code == 422
    assert client.post(f"{API}/auth/register", json={**base, "accept_terms": False}).status_code == 422
    assert client.post(f"{API}/auth/register", json=base).status_code == 201
    assert client.post(f"{API}/auth/register", json=base).status_code == 409


def test_rotas_exigem_autenticacao(client):
    assert client.get(f"{API}/dashboard").status_code == 401
    assert client.get(f"{API}/expenses", headers={"Authorization": "Bearer lixo"}).status_code == 401


def test_recuperacao_de_senha(client):
    register(client, "José", "jose@x.com")
    link = client.post(f"{API}/auth/forgot-password", json={"email": "jose@x.com"}).json()["dev_reset_link"]
    token = link.split("token=")[1]
    assert client.post(f"{API}/auth/reset-password", json={"token": token, "password": "novasenha1"}).status_code == 200
    assert client.post(f"{API}/auth/reset-password", json={"token": token, "password": "novasenha2"}).status_code == 400
    assert client.post(f"{API}/auth/login", json={"email": "jose@x.com", "password": "novasenha1"}).status_code == 200
    # e-mail inexistente não revela nada
    r = client.post(f"{API}/auth/forgot-password", json={"email": "nao@x.com"}).json()
    assert "dev_reset_link" not in r


# ---------- Casal e convites ----------
def test_convite_uso_unico_e_token_nao_fica_em_texto_puro(client, couple):
    from sqlalchemy import select
    from app.core.db import SessionLocal
    from app.models import CoupleInvitation
    with SessionLocal() as db:
        inv = db.scalar(select(CoupleInvitation))
        assert inv.token_hash != couple["token"] and len(inv.token_hash) == 64 and inv.used_at is not None
    r = client.get(f"{API}/invitations/{couple['token']}")
    assert r.status_code == 410
    hc = register(client, "Carol", "c@x.com")
    assert client.post(f"{API}/invitations/{couple['token']}/accept", headers=hc).status_code == 410


def test_convite_invalido_e_espaco_limitado_a_duas_pessoas(client, couple):
    assert client.get(f"{API}/invitations/token-falso").status_code == 404
    r = client.post(f"{API}/couple/invitations", headers=couple["a"])
    assert r.status_code == 409


def test_convite_expirado(client):
    from datetime import datetime, timedelta, timezone
    from sqlalchemy import select
    from app.core.db import SessionLocal
    from app.models import CoupleInvitation
    h = register(client, "José", "a@x.com")
    client.post(f"{API}/couple", json={"name": "Nosso espaço"}, headers=h)
    token = client.post(f"{API}/couple/invitations", headers=h).json()["link"].rsplit("/", 1)[1]
    with SessionLocal() as db:
        inv = db.scalar(select(CoupleInvitation))
        inv.expires_at = datetime.now(timezone.utc) - timedelta(hours=1)
        db.commit()
    assert client.get(f"{API}/invitations/{token}").status_code == 410


def test_sem_espaco_nao_acessa_modulos_financeiros(client):
    h = register(client, "José", "a@x.com")
    assert client.get(f"{API}/expenses", headers=h).status_code == 403


# ---------- Receitas e salários ----------
def test_salario_recorrente_gera_previsto_sem_duplicar_e_so_vira_recebido_na_confirmacao(client, couple):
    h = couple["a"]
    r = client.post(f"{API}/salary-schedules", json={"amount": "4000", "day_of_month": 5, "visibility": "shared"}, headers=h)
    assert r.status_code == 201
    for _ in range(3):  # chamadas repetidas não duplicam
        client.get(f"{API}/dashboard", headers=h)
        lst = client.get(f"{API}/incomes", headers=h).json()
    sal = [i for i in lst if i["kind"] == "salary"]
    assert len(sal) == 1 and sal[0]["status"] == "expected" and sal[0]["received_date"] is None
    d = client.get(f"{API}/dashboard", headers=h).json()["summary"]
    assert d["received"] == "0.00" and d["expected"] == "4000.00"
    c = client.post(f"{API}/incomes/{sal[0]['id']}/confirm", json={}, headers=h)
    assert c.status_code == 200 and c.json()["status"] == "received"
    assert client.post(f"{API}/incomes/{sal[0]['id']}/confirm", json={}, headers=h).status_code == 409
    d = client.get(f"{API}/dashboard", headers=h).json()["summary"]
    assert d["received"] == "4000.00" and d["expected"] == "0.00"


def test_parceiro_nao_confirma_salario_do_outro(client, couple):
    h, hb = couple["a"], couple["b"]
    client.post(f"{API}/salary-schedules", json={"amount": "4000", "day_of_month": 5, "visibility": "shared"}, headers=h)
    inc = client.get(f"{API}/incomes", headers=h).json()[0]
    assert client.post(f"{API}/incomes/{inc['id']}/confirm", json={}, headers=hb).status_code == 403


def test_lembrete_de_salario_para_hoje_e_idempotente(client, couple):
    h = couple["a"]
    client.post(f"{API}/salary-schedules", json={"amount": "4000", "day_of_month": date.today().day}, headers=h)
    for _ in range(3):
        n = client.get(f"{API}/notifications", headers=h).json()
    due = [x for x in n["items"] if x["type"] == "salary_due"]
    assert len(due) == 1 and "previsto para hoje" in due[0]["title"].lower()


# ---------- Privacidade e isolamento ----------
def test_dados_individuais_do_parceiro_sao_invisiveis(client, couple):
    ha, hb = couple["a"], couple["b"]
    r = client.post(f"{API}/incomes", json={"description": "Freela", "amount": "900", "expected_date": today(),
                                             "visibility": "private"}, headers=ha)
    inc_id = r.json()["id"]
    ex = client.post(f"{API}/expenses", json={"name": "Presente", "amount": "80", "due_date": today(),
                                               "visibility": "private"}, headers=ha).json()
    debt = client.post(f"{API}/debts", json={"description": "Cartão", "creditor": "Banco", "original_amount": "500",
                                              "installment_amount": "100", "visibility": "private"}, headers=ha).json()
    assert client.get(f"{API}/incomes", headers=hb).json() == []
    assert client.get(f"{API}/expenses", headers=hb).json() == []
    assert client.get(f"{API}/debts", headers=hb).json()["debts"] == []
    assert client.post(f"{API}/expenses/{ex['id']}/pay", json={}, headers=hb).status_code == 404
    assert client.delete(f"{API}/expenses/{ex['id']}", headers=hb).status_code == 404
    assert client.post(f"{API}/debts/{debt['id']}/payments", json={}, headers=hb).status_code == 404
    assert client.patch(f"{API}/incomes/{inc_id}", json={"amount": "1"}, headers=hb).status_code == 404
    # nem o painel do parceiro nem o relatório vazam os valores
    dash = client.get(f"{API}/dashboard?scope=couple", headers=hb).json()
    assert dash["summary"]["received"] == "0.00" and dash["cards"]["debts"]["open_total"] == "0.00"
    rep = client.get(f"{API}/reports?start={today()}&end={today()}&group_by=person", headers=hb).json()
    assert rep["rows"] == []
    assert "Presente" not in str(client.get(f"{API}/audit", headers=hb).json())


def test_isolamento_entre_casais(client, couple):
    ha = couple["a"]
    ex = client.post(f"{API}/expenses", json={"name": "Aluguel", "amount": "1500", "due_date": today()}, headers=ha).json()
    goal = client.post(f"{API}/goals", json={"name": "Viagem", "kind": "travel", "target_amount": "6000"}, headers=ha).json()
    cat = client.get(f"{API}/categories", headers=ha).json()[0]["id"]
    hx = register(client, "Outro", "outro@x.com")
    client.post(f"{API}/couple", json={"name": "Outro espaço"}, headers=hx)
    assert client.get(f"{API}/expenses", headers=hx).json() == []
    assert client.post(f"{API}/expenses/{ex['id']}/pay", json={}, headers=hx).status_code == 404
    assert client.get(f"{API}/goals/{goal['id']}", headers=hx).status_code == 404
    assert client.post(f"{API}/goals/{goal['id']}/contributions", json={"amount": "10"}, headers=hx).status_code == 404
    assert client.post(f"{API}/expenses", json={"name": "x", "amount": "1", "due_date": today(),
                                                 "category_id": cat}, headers=hx).status_code == 422
    assert client.get(f"{API}/goals", headers=hx).json() == []


# ---------- Despesas e divisão ----------
def _expense(client, h, **kw):
    body = {"name": "Conta", "amount": "3000", "due_date": today(), **kw}
    r = client.post(f"{API}/expenses", json=body, headers=h)
    assert r.status_code == 201, r.text
    return r.json()


def test_divisao_proporcional_igualitaria_e_personalizada(client, couple):
    ha = couple["a"]
    p = _expense(client, ha, split_mode="proportional")
    assert {s["user_id"]: s["amount"] for s in p["splits"]} == {couple["a_id"]: "2000.00", couple["b_id"]: "1000.00"}
    e = _expense(client, ha, split_mode="equal")
    assert {s["amount"] for s in e["splits"]} == {"1500.00"}
    c = _expense(client, ha, split_mode="custom", custom_split={couple["a_id"]: "500", couple["b_id"]: "2500"})
    assert {s["user_id"]: s["amount"] for s in c["splits"]}[couple["b_id"]] == "2500.00"
    bad = client.post(f"{API}/expenses", json={"name": "x", "amount": "100", "due_date": today(), "split_mode": "custom",
                                                "custom_split": {couple["a_id"]: "10", couple["b_id"]: "10"}}, headers=ha)
    assert bad.status_code == 422


def test_despesa_pendente_nao_e_paga_e_acerto_considera_so_pagas(client, couple):
    ha, hb = couple["a"], couple["b"]
    e = _expense(client, ha, split_mode="proportional")
    s = client.get(f"{API}/settlements", headers=ha).json()
    assert all(x["paid"] == "0.00" for x in s["members"]) and s["transfer"] is None
    d = client.get(f"{API}/dashboard", headers=ha).json()["summary"]
    assert d["paid"] == "0.00" and d["pending"] == "3000.00"
    assert client.post(f"{API}/expenses/{e['id']}/pay", json={}, headers=hb).status_code == 200
    assert client.post(f"{API}/expenses/{e['id']}/pay", json={}, headers=hb).status_code == 409
    s = client.get(f"{API}/settlements", headers=ha).json()
    # José é o responsável pelo pagamento (pagou 3000, deveria 2000): Ana deve 1000 a ele
    assert s["transfer"] == {"from": "Ana", "to": "José", "amount": "1000.00"}
    d = client.get(f"{API}/dashboard", headers=ha).json()["summary"]
    assert d["paid"] == "3000.00" and d["pending"] == "0.00"


def test_responsavel_pelo_pagamento_e_historico(client, couple):
    e = _expense(client, couple["a"], payer_id=couple["b_id"])
    assert e["owner_name"] == "Ana"
    hist = client.get(f"{API}/audit", headers=couple["b"]).json()
    assert any(x["entity"] == "expense" and x["action"] == "create" for x in hist)


def test_nova_despesa_compartilhada_notifica_parceiro(client, couple):
    _expense(client, couple["a"])
    n = client.get(f"{API}/notifications", headers=couple["b"]).json()
    assert any(x["type"] == "shared_expense" for x in n["items"])


def test_preferencias_de_notificacao(client, couple):
    client.put(f"{API}/auth/me/notification-preferences", json={"prefs": {"partner": False}}, headers=couple["b"])
    _expense(client, couple["a"])
    n = client.get(f"{API}/notifications", headers=couple["b"]).json()
    assert not any(x["type"] == "shared_expense" for x in n["items"])


def test_conta_atrasada_e_marcar_lida(client, couple):
    _expense(client, couple["a"], name="Luz", due_date=(date.today() - timedelta(days=3)).isoformat())
    n = client.get(f"{API}/notifications", headers=couple["a"]).json()
    assert n["unread"] >= 1 and any(x["type"] == "bill_overdue" for x in n["items"])
    assert client.post(f"{API}/notifications/read-all", headers=couple["a"]).status_code == 200
    assert client.get(f"{API}/notifications", headers=couple["a"]).json()["unread"] == 0


def test_recorrencia_gera_uma_vez_por_mes(client, couple):
    ha = couple["a"]
    client.post(f"{API}/recurring", json={"name": "Internet", "amount": "120", "day_of_month": 10}, headers=ha)
    a = client.post(f"{API}/recurring/generate", headers=ha).json()
    b = client.post(f"{API}/recurring/generate", headers=ha).json()
    assert (a["created"], a["skipped"]) == (1, 0) and (b["created"], b["skipped"]) == (0, 1)
    assert len([x for x in client.get(f"{API}/expenses", headers=ha).json() if x["name"] == "Internet"]) == 1


# ---------- Dívidas ----------
def test_pagamento_de_divida_atualiza_saldo(client, couple):
    ha = couple["a"]
    d = client.post(f"{API}/debts", json={"description": "Sofá", "creditor": "Loja", "original_amount": "300",
                                           "installments_total": 3, "installment_amount": "100"}, headers=ha).json()
    r = client.post(f"{API}/debts/{d['id']}/payments", json={}, headers=couple["b"]).json()
    assert r["balance"] == "200.00" and r["installments_paid"] == 1 and r["installments_remaining"] == 2
    client.post(f"{API}/debts/{d['id']}/payments", json={}, headers=ha)
    r = client.post(f"{API}/debts/{d['id']}/payments", json={}, headers=ha).json()
    assert r["balance"] == "0.00" and r["status"] == "paid"
    assert client.post(f"{API}/debts/{d['id']}/payments", json={}, headers=ha).status_code == 409
    lst = client.get(f"{API}/debts", headers=ha).json()
    assert lst["total_open_balance"] == "0.00"


def test_planejador_de_dividas(client, couple):
    ha = couple["a"]
    for desc, rate in (("A", "1"), ("B", "9")):
        client.post(f"{API}/debts", json={"description": desc, "creditor": "Banco", "original_amount": "1000",
                                           "installments_total": 10, "installment_amount": "100",
                                           "interest_rate_monthly": rate}, headers=ha)
    p = client.post(f"{API}/debts/planner", json={"extra_monthly": "200"}, headers=ha).json()
    assert p["priority"][0]["description"] == "B" and p["with_extra"]["months"] < p["current_pace"]["months"]
    assert "educacional" in p["disclaimer"].lower()


# ---------- Metas ----------
def test_meta_nao_e_divida_e_contribuicoes_nao_sao_despesas(client, couple):
    ha, hb = couple["a"], couple["b"]
    g = client.post(f"{API}/goals", json={"name": "Reserva", "kind": "emergency", "target_amount": "6000"}, headers=ha).json()
    assert client.get(f"{API}/debts", headers=ha).json()["debts"] == []
    client.post(f"{API}/goals/{g['id']}/contributions", json={"amount": "200"}, headers=ha)
    r = client.post(f"{API}/goals/{g['id']}/contributions", json={"amount": "150"}, headers=hb).json()
    assert r["accumulated"] == "350.00" and r["remaining"] == "5650.00"
    assert {c["user_name"] for c in r["contributions"]} == {"José", "Ana"}
    assert client.get(f"{API}/dashboard", headers=ha).json()["summary"]["paid"] == "0.00"
    s = client.get(f"{API}/dashboard", headers=ha).json()["summary"]
    assert s["reserved_for_goals"] == "350.00" and r["virtual"] is True


def test_meta_atingida_notifica(client, couple):
    g = client.post(f"{API}/goals", json={"name": "Viagem", "kind": "travel", "target_amount": "100"}, headers=couple["a"]).json()
    client.post(f"{API}/goals/{g['id']}/contributions", json={"amount": "100"}, headers=couple["a"])
    n = client.get(f"{API}/notifications", headers=couple["b"]).json()["items"]
    assert len([x for x in n if x["type"] == "goal_reached"]) == 1


# ---------- Planejamento mensal ----------
def test_planejamento_exemplo_aprovacao_e_nova_aprovacao(client, couple):
    ha, hb = couple["a"], couple["b"]
    ym = date.today().strftime("%Y-%m")
    allocs = [("house", "Casa", "2100"), ("personal", "Despesas pessoais", "850"), ("debts", "Dívidas", "600"),
              ("emergency", "Reserva de emergência", "500"), ("travel", "Viagem", "300"), ("free", "Dinheiro livre", "1650")]
    body = {"total_income": "6000", "allocations": [{"bucket": b, "label": l, "amount": a} for b, l, a in allocs]}
    r = client.put(f"{API}/budgets?month={ym}", json=body, headers=ha).json()
    assert r["unallocated"] == "0.00" and r["status"] == "draft" and not r["over_allocated"]
    assert client.post(f"{API}/budgets/approve?month={ym}", headers=hb).status_code == 409
    assert client.post(f"{API}/budgets/submit?month={ym}", headers=ha).json()["status"] == "awaiting_approval"
    n = client.get(f"{API}/notifications", headers=hb).json()["items"]
    assert any(x["type"] == "budget_approval" for x in n)
    assert client.post(f"{API}/budgets/approve?month={ym}", headers=hb).json()["status"] == "approved"
    # editar um planejamento aprovado exige nova aprovação
    body["allocations"][0]["amount"] = "2200"
    r = client.put(f"{API}/budgets?month={ym}", json=body, headers=hb).json()
    assert r["status"] == "awaiting_approval" and r["over_allocated"]
    assert client.post(f"{API}/budgets/request-revision?month={ym}", headers=ha).json()["status"] == "revision_required"


def test_planejamento_nao_conta_como_gasto_realizado(client, couple):
    ym = date.today().strftime("%Y-%m")
    client.put(f"{API}/budgets?month={ym}", json={"total_income": "1000", "allocations": [
        {"bucket": "house", "label": "Casa", "amount": "900"}]}, headers=couple["a"])
    d = client.get(f"{API}/dashboard", headers=couple["a"]).json()["summary"]
    assert d["paid"] == "0.00" and d["pending"] == "0.00"
    _expense(client, couple["a"], amount="1000")
    c = client.post(f"{API}/expenses/{client.get(f'{API}/expenses', headers=couple['a']).json()[0]['id']}/pay", json={}, headers=couple["a"])
    b = client.get(f"{API}/budgets?month={ym}", headers=couple["a"]).json()
    assert b["allocations"][0]["realized"] == "1000.00" and b["allocations"][0]["over"] is True


# ---------- Dashboard, relatórios, simulador, educação ----------
def test_dashboard_vazio_funciona(client, couple):
    d = client.get(f"{API}/dashboard", headers=couple["a"]).json()
    assert d["summary"]["budget_balance_estimate"] == "0.00" and d["upcoming"] == []
    assert len(d["charts"]["income_vs_expenses"]) == 6 and d["cards"]["emergency"] is None


def test_relatorio_por_categoria_e_calendario(client, couple):
    ha = couple["a"]
    cats = {c["name"]: c["id"] for c in client.get(f"{API}/categories", headers=ha).json()}
    _expense(client, ha, name="Mercado", amount="400", category_id=cats["Supermercado"])
    rep = client.get(f"{API}/reports?start={today()}&end={today()}&group_by=category", headers=ha).json()
    assert rep["rows"][0]["label"] == "Supermercado" and rep["rows"][0]["total"] == "400.00"
    ym = date.today().strftime("%Y-%m")
    assert any(e["type"] == "expense" for e in client.get(f"{API}/calendar?month={ym}", headers=ha).json())


def test_simulador_e_assistente_deterministicos(client, couple):
    r = client.post(f"{API}/simulator/purchase", json={"price": "2000", "payment": "installments", "installments": 10}, headers=couple["a"]).json()
    assert r["monthly_cost"] == "200.00" and "disclaimer" in r
    a = client.post(f"{API}/assistant/ask", json={"question": "Podemos comprar uma televisão de R$ 2.000?"}, headers=couple["a"]).json()
    assert a["ai"] is False and "2000.00" in a["answer"]


def test_educacao_e_progresso(client, couple):
    e = client.get(f"{API}/education", headers=couple["a"]).json()
    assert e["total"] == 10 and e["completed"] == 0
    cid = e["items"][0]["id"]
    assert client.post(f"{API}/education/{cid}/complete", headers=couple["a"]).json()["completed"] is True
    assert client.get(f"{API}/education", headers=couple["a"]).json()["completed"] == 1
    assert client.get(f"{API}/education", headers=couple["b"]).json()["completed"] == 0


def test_revisao_mensal(client, couple):
    ym = date.today().strftime("%Y-%m")
    r = client.post(f"{API}/reviews", json={"month": ym, "notes": "Foi bem", "goals_next_month": "Guardar mais"}, headers=couple["a"])
    assert r.status_code == 201
    assert client.get(f"{API}/reviews", headers=couple["b"]).json()[0]["notes"] == "Foi bem"
