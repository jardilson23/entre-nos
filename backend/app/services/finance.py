"""Regras financeiras puras (sem acesso a banco). Todo cálculo monetário usa Decimal."""
from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal
from typing import Mapping

CENT = Decimal("0.01")
ZERO = Decimal("0.00")


def q(value) -> Decimal:
    return Decimal(value).quantize(CENT, rounding=ROUND_HALF_UP)


def distribute(amount: Decimal, weights: Mapping[str, Decimal]) -> dict[str, Decimal]:
    """Divide `amount` proporcionalmente a `weights` sem perder centavos.
    A soma das partes é sempre exatamente `amount`."""
    amount = q(amount)
    total_w = sum((Decimal(w) for w in weights.values()), Decimal(0))
    keys = list(weights)
    if not keys:
        return {}
    if total_w <= 0:
        weights = {k: Decimal(1) for k in keys}
        total_w = Decimal(len(keys))
    parts = {k: (amount * Decimal(weights[k]) / total_w).quantize(CENT, rounding="ROUND_DOWN") for k in keys}
    remainder = amount - sum(parts.values(), Decimal(0))
    i = 0
    while remainder > 0:
        parts[keys[i % len(keys)]] += CENT
        remainder -= CENT
        i += 1
    return parts


def compute_split(amount: Decimal, mode: str, member_ids: list[str],
                  incomes: Mapping[str, Decimal] | None = None,
                  custom: Mapping[str, Decimal] | None = None) -> dict[str, Decimal]:
    """mode: equal (50/50) | proportional (renda de referência) | custom (valores informados)."""
    amount = q(amount)
    if mode == "custom":
        if not custom:
            raise ValueError("Informe os valores da divisão personalizada.")
        parts = {m: q(custom.get(m, 0)) for m in member_ids}
        if sum(parts.values(), Decimal(0)) != amount:
            raise ValueError("A soma da divisão personalizada deve ser igual ao valor da despesa.")
        return parts
    if mode == "proportional":
        inc = {m: Decimal((incomes or {}).get(m, 0)) for m in member_ids}
        if all(v > 0 for v in inc.values()):
            return distribute(amount, inc)
        # sem renda de referência para todos: cai para divisão igualitária
    return distribute(amount, {m: Decimal(1) for m in member_ids})


def settlement(paid_by: Mapping[str, Decimal], owed: Mapping[str, Decimal]) -> dict:
    """Acerto entre os integrantes considerando apenas despesas compartilhadas PAGAS.
    balance > 0: pagou a mais (tem a receber); balance < 0: deve ao parceiro."""
    users = set(paid_by) | set(owed)
    rows = {}
    for u in users:
        p, o = q(paid_by.get(u, 0)), q(owed.get(u, 0))
        rows[u] = {"paid": p, "should_pay": o, "balance": q(p - o)}
    transfer = None
    debtors = [u for u, r in rows.items() if r["balance"] < 0]
    creditors = [u for u, r in rows.items() if r["balance"] > 0]
    if len(debtors) == 1 and len(creditors) == 1:
        transfer = {"from": debtors[0], "to": creditors[0], "amount": -rows[debtors[0]]["balance"]}
    return {"members": rows, "transfer": transfer}


def apply_debt_payment(balance: Decimal, installments_paid: int, installments_total: int,
                       amount: Decimal) -> tuple[Decimal, int, str]:
    """Abate o pagamento do saldo devedor. Nunca deixa o saldo negativo."""
    amount = q(amount)
    if amount <= 0:
        raise ValueError("O valor do pagamento deve ser maior que zero.")
    new_balance = max(ZERO, q(balance) - amount)
    new_paid = min(installments_total, installments_paid + 1)
    status = "paid" if new_balance == 0 else "open"
    if status == "paid":
        new_paid = installments_total
    return new_balance, new_paid, status


def goal_progress(target: Decimal, accumulated: Decimal) -> dict:
    target, accumulated = q(target), q(accumulated)
    pct = float(min(Decimal(100), (accumulated / target * 100))) if target > 0 else 0.0
    return {"percent": round(pct, 1), "remaining": max(ZERO, q(target - accumulated)), "reached": accumulated >= target > 0}


def months_between(start_ym: str, end_ym: str) -> int:
    sy, sm = map(int, start_ym.split("-"))
    ey, em = map(int, end_ym.split("-"))
    return (ey - sy) * 12 + (em - sm)


def goal_required_monthly(target: Decimal, accumulated: Decimal, months_left: int) -> Decimal | None:
    remaining = max(ZERO, q(target) - q(accumulated))
    if months_left <= 0:
        return None
    return q(remaining / months_left)


def budget_summary(total_income: Decimal, allocations: list[Decimal]) -> dict:
    allocated = q(sum(allocations, Decimal(0)))
    return {"allocated": allocated, "unallocated": q(q(total_income) - allocated),
            "over_allocated": allocated > q(total_income)}


def payoff_plan(debts: list[dict], extra_monthly: Decimal = ZERO, max_months: int = 600) -> dict:
    """Simulação educacional (método avalanche: maior juros primeiro).
    debts: [{id, balance, installment, rate_monthly(%)}]"""
    work = [{"id": d["id"], "balance": q(d["balance"]), "pay": q(d["installment"]),
             "rate": Decimal(d["rate_monthly"]) / 100} for d in debts if q(d["balance"]) > 0]
    order = [d["id"] for d in sorted(work, key=lambda d: d["rate"], reverse=True)]
    if not work:
        return {"months": 0, "total_interest": ZERO, "order": [], "feasible": True}
    total_interest = ZERO
    month = 0
    while any(d["balance"] > 0 for d in work) and month < max_months:
        month += 1
        freed = ZERO
        for d in work:
            if d["balance"] <= 0:
                continue
            interest = q(d["balance"] * d["rate"])
            total_interest += interest
            d["balance"] += interest
            pay = min(d["pay"], d["balance"])
            d["balance"] = q(d["balance"] - pay)
        pool = q(extra_monthly) + sum((d["pay"] for d in work if d["balance"] <= 0), Decimal(0))
        for did in order:
            target = next(d for d in work if d["id"] == did)
            if target["balance"] > 0 and pool > 0:
                pay = min(pool, target["balance"])
                target["balance"] = q(target["balance"] - pay)
                pool -= pay
    feasible = all(d["balance"] <= 0 for d in work)
    return {"months": month, "total_interest": q(total_interest), "order": order, "feasible": feasible}


def purchase_impact(price: Decimal, installments: int, free_money: Decimal, monthly_commitments: Decimal,
                    monthly_income: Decimal, goal_monthly: Decimal, payment: str) -> dict:
    """Impacto de uma compra no orçamento e nas metas (sem juros: parcelas iguais)."""
    price = q(price)
    n = max(1, installments) if payment == "installments" else 1
    monthly = q(price / n)
    after_free = q(free_money - monthly)
    committed_after = q(monthly_commitments + monthly)
    ratio = float(committed_after / monthly_income) if monthly_income > 0 else None
    verdict = "ok"
    if after_free < 0:
        verdict = "nao_cabe"
    elif ratio is not None and ratio > 0.8 or (goal_monthly > 0 and after_free < goal_monthly * Decimal("0.5")):
        verdict = "atencao"
    return {"monthly_cost": monthly, "installments": n, "free_money_after": after_free,
            "committed_after": committed_after, "commitment_ratio": ratio, "verdict": verdict,
            "months_of_goal_delay": None if goal_monthly <= 0 else
            int((price / goal_monthly).to_integral_value(rounding="ROUND_CEILING"))}
