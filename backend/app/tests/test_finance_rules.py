from decimal import Decimal as D

import pytest

from app.services.finance import (apply_debt_payment, budget_summary, compute_split, distribute, goal_progress,
                                  payoff_plan, purchase_impact, settlement)


def test_split_proportional_exemplo_da_especificacao():
    r = compute_split(D("3000"), "proportional", ["a", "b"], {"a": D(4000), "b": D(2000)})
    assert r == {"a": D("2000.00"), "b": D("1000.00")}


def test_split_igualitario_nao_perde_centavos():
    r = distribute(D("100.00"), {"a": D(1), "b": D(1), "c": D(1)})
    assert sum(r.values()) == D("100.00")


def test_split_proporcional_sem_renda_cai_para_igualitario():
    assert compute_split(D("100"), "proportional", ["a", "b"], {"a": D(0), "b": D(100)}) == {"a": D("50.00"), "b": D("50.00")}


def test_split_personalizado_valida_soma():
    assert compute_split(D("100"), "custom", ["a", "b"], custom={"a": D(30), "b": D(70)})["b"] == D("70.00")
    with pytest.raises(ValueError):
        compute_split(D("100"), "custom", ["a", "b"], custom={"a": D(30), "b": D(60)})


def test_acerto_entre_integrantes():
    r = settlement({"a": D(300), "b": D(0)}, {"a": D(200), "b": D(100)})
    assert r["transfer"] == {"from": "b", "to": "a", "amount": D("100.00")}


def test_pagamento_de_divida_atualiza_saldo_e_nunca_fica_negativo():
    assert apply_debt_payment(D("300"), 0, 3, D("100")) == (D("200.00"), 1, "open")
    assert apply_debt_payment(D("100"), 2, 3, D("100")) == (D("0.00"), 3, "paid")
    assert apply_debt_payment(D("50"), 0, 3, D("100"))[0] == D("0.00")
    with pytest.raises(ValueError):
        apply_debt_payment(D("50"), 0, 3, D("0"))


def test_meta_progresso_exemplo():
    p = goal_progress(D("6000"), D("2400"))
    assert p["percent"] == 40.0 and p["remaining"] == D("3600.00") and not p["reached"]


def test_planejamento_exemplo_soma_exata():
    s = budget_summary(D("6000"), [D(2100), D(850), D(600), D(500), D(300), D(1650)])
    assert s["unallocated"] == D("0.00") and not s["over_allocated"]
    assert budget_summary(D("1000"), [D(1200)])["over_allocated"]


def test_quitacao_com_juros_demora_mais_que_sem_juros():
    sem = payoff_plan([{"id": "x", "balance": D(1000), "installment": D(200), "rate_monthly": D(0)}])
    com = payoff_plan([{"id": "x", "balance": D(1000), "installment": D(200), "rate_monthly": D(5)}])
    assert sem["months"] == 5 and com["months"] > 5 and com["total_interest"] > 0


def test_extra_acelera_quitacao_e_prioriza_maior_juros():
    d = [{"id": "baixo", "balance": D(1000), "installment": D(100), "rate_monthly": D(1)},
         {"id": "alto", "balance": D(1000), "installment": D(100), "rate_monthly": D(8)}]
    assert payoff_plan(d)["order"][0] == "alto"
    assert payoff_plan(d, D(200))["months"] < payoff_plan(d)["months"]


def test_simulador_nao_cabe():
    r = purchase_impact(D(2000), 1, D(500), D(3000), D(4000), D(300), "cash")
    assert r["verdict"] == "nao_cabe"
