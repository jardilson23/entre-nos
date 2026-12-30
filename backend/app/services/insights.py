"""Resumo, relatórios, fechamento mensal, simulador e assistente (determinístico, sem IA externa)."""
import re
import uuid
from datetime import date
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import Ctx, month_bounds, visible
from app.models import (Category, CoupleMembership, Debt, DebtPayment, Expense, ExpenseSplit, Goal, GoalContribution,
                        Income, MonthlyBudget)
from app.services.finance import ZERO, goal_progress, payoff_plan, purchase_impact, q
from app.services.ledger import goal_accumulated, income_refs, member_names
from app.services.serializers import expense_out, m


def prev_months(ym: str, n: int) -> list[str]:
    y, mo = map(int, ym.split("-"))
    out = []
    for i in range(n - 1, -1, -1):
        t = y * 12 + (mo - 1) - i
        out.append(f"{t // 12}-{t % 12 + 1:02d}")
    return out


def S(db, col, *conds) -> Decimal:
    return Decimal(db.scalar(select(func.coalesce(func.sum(col), 0)).where(*conds)))


def conds(ctx: Ctx, scope: str):
    """couple = só o que é compartilhado; mine = o que é do próprio usuário (nunca do parceiro)."""
    if scope == "mine":
        return ([Income.couple_id == ctx.couple_id, Income.owner_id == ctx.uid],
                [Expense.couple_id == ctx.couple_id, Expense.owner_id == ctx.uid, Expense.visibility == "private"],
                [Debt.couple_id == ctx.couple_id, Debt.owner_id == ctx.uid])
    return ([Income.couple_id == ctx.couple_id, Income.visibility == "shared"],
            [Expense.couple_id == ctx.couple_id, Expense.visibility == "shared"],
            [Debt.couple_id == ctx.couple_id, Debt.visibility == "shared"])


def month_totals(db, ctx, ym, scope):
    ic, ec, dc = conds(ctx, scope)
    s, e = month_bounds(ym)
    received = S(db, Income.amount, *ic, Income.status == "received", Income.received_date >= s, Income.received_date < e)
    expected = S(db, Income.amount, *ic, Income.status == "expected", Income.expected_date >= s, Income.expected_date < e)
    paid = S(db, Expense.amount, *ec, Expense.status == "paid", Expense.paid_date >= s, Expense.paid_date < e)
    pending = S(db, Expense.amount, *ec, Expense.status == "pending", Expense.due_date >= s, Expense.due_date < e)
    gc = [GoalContribution.contributed_on >= s, GoalContribution.contributed_on < e]
    if scope == "mine":
        gc.append(GoalContribution.user_id == ctx.uid)
    goal_ids = select(Goal.id).where(Goal.couple_id == ctx.couple_id)
    contrib = S(db, GoalContribution.amount, GoalContribution.goal_id.in_(goal_ids), *gc)
    debt_paid = S(db, DebtPayment.amount, DebtPayment.debt_id.in_(select(Debt.id).where(*dc)),
                  DebtPayment.paid_on >= s, DebtPayment.paid_on < e)
    return {"received": received, "expected": expected, "paid": paid, "pending": pending,
            "reserved": contrib, "debt_paid": debt_paid}


def dashboard(db: Session, ctx: Ctx, ym: str, scope: str) -> dict:
    ic, ec, dc = conds(ctx, scope)
    t = month_totals(db, ctx, ym, scope)
    names = member_names(db, ctx)
    # Saldo orçamentário ESTIMADO (não é saldo bancário). Contribuições e pagamentos de dívida são fluxos
    # próprios, não despesas de consumo: entram uma única vez.
    budget_balance = q(t["received"] + t["expected"] - t["paid"] - t["pending"] - t["reserved"] - t["debt_paid"])
    debts = db.scalars(select(Debt).where(*dc, Debt.status == "open")).all()
    goals = db.scalars(select(Goal).where(Goal.couple_id == ctx.couple_id)).all()

    def goal_card(kind):
        gs = [g for g in goals if g.kind == kind]
        if not gs:
            return None
        acc = sum((goal_accumulated(db, g.id) for g in gs), Decimal(0))
        tgt = sum((g.target_amount for g in gs), Decimal(0))
        return {"accumulated": m(acc), "target": m(tgt), "percent": goal_progress(tgt, acc)["percent"],
                "virtual": True}

    cards = {"house": {"paid": m(S(db, Expense.amount, *conds(ctx, "couple")[1], Expense.status == "paid",
                                   Expense.paid_date >= month_bounds(ym)[0], Expense.paid_date < month_bounds(ym)[1])),
                       "pending": m(S(db, Expense.amount, *conds(ctx, "couple")[1], Expense.status == "pending",
                                      Expense.due_date >= month_bounds(ym)[0], Expense.due_date < month_bounds(ym)[1]))},
             "personal": {"paid": m(S(db, Expense.amount, *conds(ctx, "mine")[1], Expense.status == "paid",
                                      Expense.paid_date >= month_bounds(ym)[0], Expense.paid_date < month_bounds(ym)[1])),
                          "pending": m(S(db, Expense.amount, *conds(ctx, "mine")[1], Expense.status == "pending",
                                         Expense.due_date >= month_bounds(ym)[0], Expense.due_date < month_bounds(ym)[1]))},
             "debts": {"open_total": m(sum((d.balance for d in debts), Decimal(0))),
                       "monthly": m(sum((d.installment_amount for d in debts), Decimal(0))), "count": len(debts)},
             "emergency": goal_card("emergency"), "travel": goal_card("travel"),
             "free_money": m(budget_balance)}
    # divisão financeira dos gastos compartilhados do mês
    s, e = month_bounds(ym)
    shared_ids = select(Expense.id).where(*conds(ctx, "couple")[1], Expense.due_date >= s, Expense.due_date < e)
    total_shared = S(db, Expense.amount, *conds(ctx, "couple")[1], Expense.due_date >= s, Expense.due_date < e)
    shares = {str(u): S(db, ExpenseSplit.amount, ExpenseSplit.expense_id.in_(shared_ids), ExpenseSplit.user_id == u)
              for u in ctx.member_ids}
    refs = income_refs(db, ctx.couple_id)
    division = {"mode_total_shared": m(total_shared),
                "members": [{"user_id": u, "name": names.get(uuid.UUID(u), ""), "share": m(v),
                             "income_reference": m(refs.get(u, 0))} for u, v in shares.items()]}
    # próximos vencimentos
    today = date.today()
    up = db.scalars(select(Expense).where(visible(Expense, ctx), Expense.status == "pending",
                                          Expense.due_date <= date.fromordinal(today.toordinal() + 30))
                    .order_by(Expense.due_date).limit(8)).all()
    months = prev_months(ym, 6)
    series = []
    for mm in months:
        tt = month_totals(db, ctx, mm, scope)
        series.append({"month": mm, "income": m(tt["received"] + tt["expected"]), "received": m(tt["received"]),
                       "expenses": m(tt["paid"] + tt["pending"]), "contributions": m(tt["reserved"])})
    cat_rows = db.execute(select(Category.name, func.sum(Expense.amount)).join(Expense, Expense.category_id == Category.id,
                                                                               isouter=False)
                          .where(*ec, Expense.due_date >= s, Expense.due_date < e).group_by(Category.name)).all()
    uncategorized = S(db, Expense.amount, *ec, Expense.category_id.is_(None), Expense.due_date >= s, Expense.due_date < e)
    by_cat = [{"name": n, "total": m(v)} for n, v in sorted(cat_rows, key=lambda r: -r[1])]
    if uncategorized:
        by_cat.append({"name": "Sem categoria", "total": m(uncategorized)})
    goals_evo = [{"month": r["month"], "contributions": r["contributions"]} for r in series]
    cur, prev = series[-1], series[-2]
    return {"month": ym, "scope": scope,
            "greeting_names": [x for x in names.values()],
            "summary": {"received": m(t["received"]), "expected": m(t["expected"]), "paid": m(t["paid"]),
                        "pending": m(t["pending"]), "reserved_for_goals": m(t["reserved"]),
                        "debt_payments": m(t["debt_paid"]), "debt_open_total": cards["debts"]["open_total"],
                        "budget_balance_estimate": m(budget_balance)},
            "cards": cards, "division": division,
            "upcoming": [expense_out(x, ctx, names) for x in up],
            "charts": {"income_vs_expenses": series, "expenses_by_category": by_cat, "goals_evolution": goals_evo,
                       "month_comparison": {"current": cur["expenses"], "previous": prev["expenses"]},
                       "participation": division["members"]},
            "disclaimer": "Saldo orçamentário estimado a partir dos lançamentos; não é saldo bancário."}


def report(db: Session, ctx: Ctx, start: date, end: date, group_by: str) -> dict:
    names = member_names(db, ctx)
    base = [visible(Expense, ctx), Expense.due_date >= start, Expense.due_date <= end]
    rows = []
    if group_by == "goal":
        for g in db.scalars(select(Goal).where(Goal.couple_id == ctx.couple_id)):
            tot = S(db, GoalContribution.amount, GoalContribution.goal_id == g.id,
                    GoalContribution.contributed_on >= start, GoalContribution.contributed_on <= end)
            cnt = db.scalar(select(func.count()).where(GoalContribution.goal_id == g.id,
                                                       GoalContribution.contributed_on >= start,
                                                       GoalContribution.contributed_on <= end))
            rows.append({"label": g.name, "total": m(tot), "count": cnt})
    else:
        exps = db.scalars(select(Expense).where(*base)).all()
        agg: dict[str, list] = {}
        for x in exps:
            if group_by == "category":
                key = x.category.name if x.category else "Sem categoria"
            elif group_by == "person":
                key = names.get(x.owner_id, "—")
            else:
                key = "Compartilhada" if x.visibility == "shared" else "Individual"
            a = agg.setdefault(key, [ZERO, 0, ZERO])
            a[0] += x.amount
            a[1] += 1
            a[2] += x.amount if x.status == "paid" else 0
        rows = [{"label": k, "total": m(v[0]), "count": v[1], "paid": m(v[2]),
                 "pending": m(v[0] - v[2])} for k, v in sorted(agg.items(), key=lambda kv: -kv[1][0])]
    inc = S(db, Income.amount, visible(Income, ctx), Income.status == "received", Income.received_date >= start,
            Income.received_date <= end)
    return {"start": start.isoformat(), "end": end.isoformat(), "group_by": group_by, "rows": rows,
            "total": m(sum((Decimal(r["total"]) for r in rows), Decimal(0))), "income_received": m(inc)}


def closing(db: Session, ctx: Ctx, ym: str) -> dict:
    t = month_totals(db, ctx, ym, "couple")
    prev = prev_months(ym, 2)[0]
    tp = month_totals(db, ctx, prev, "couple")
    b = db.scalar(select(MonthlyBudget).where(MonthlyBudget.couple_id == ctx.couple_id, MonthlyBudget.month == ym))
    house = next((a.amount for a in b.allocations if a.bucket == "house"), None) if b else None
    s, e = month_bounds(ym)
    pend = db.scalars(select(Expense).where(visible(Expense, ctx), Expense.status == "pending",
                                            Expense.due_date >= s, Expense.due_date < e)).all()
    names = member_names(db, ctx)
    return {"month": ym, "received": m(t["received"]), "spent": m(t["paid"]), "contributed_to_goals": m(t["reserved"]),
            "saved_vs_budget": m(house - t["paid"]) if house is not None else None,
            "pending_expenses": [expense_out(x, ctx, names) for x in pend],
            "previous": {"month": prev, "received": m(tp["received"]), "spent": m(tp["paid"])},
            "spent_change": m(t["paid"] - tp["paid"]),
            "note": "Considera apenas lançamentos compartilhados do casal."}


def _free_context(db, ctx, shared: bool):
    ym = date.today().strftime("%Y-%m")
    scope = "couple" if shared else "mine"
    t = month_totals(db, ctx, ym, scope)
    income = t["received"] + t["expected"]
    used_ref = False
    if income <= 0:
        refs = income_refs(db, ctx.couple_id)
        income = sum(refs.values(), Decimal(0)) if shared else refs.get(str(ctx.uid), ZERO)
        used_ref = income > 0
    ic, ec, dc = conds(ctx, scope)
    debt_monthly = S(db, Debt.installment_amount, *dc, Debt.status == "open")
    goal_monthly = S(db, Goal.monthly_contribution, Goal.couple_id == ctx.couple_id) if shared else ZERO
    committed = t["paid"] + t["pending"] + debt_monthly + goal_monthly
    free = income - committed
    return {"income": income, "free": free, "committed": committed - 0, "goal_monthly": goal_monthly,
            "used_reference_income": used_ref, "totals": t, "debt_monthly": debt_monthly}


def simulate_purchase(db, ctx, price, payment, installments, shared):
    c = _free_context(db, ctx, shared)
    imp = purchase_impact(price, installments, c["free"], c["committed"], c["income"], c["goal_monthly"], payment)
    msgs = {"ok": "Cabe no orçamento do mês com folga.",
            "atencao": "Cabe, mas aperta o orçamento ou atrasa as metas. Vale conversar antes.",
            "nao_cabe": "Não cabe no dinheiro livre estimado deste mês."}
    return {**{k: (m(v) if isinstance(v, Decimal) else v) for k, v in imp.items()},
            "message": msgs[imp["verdict"]], "monthly_income_used": m(c["income"]),
            "free_money_before": m(c["free"]), "used_reference_income": c["used_reference_income"],
            "disclaimer": "Simulação educacional, sem juros de parcelamento."}


def ask(db: Session, ctx: Ctx, question: str) -> dict:
    """Análises determinísticas sobre os dados autorizados. Não há IA externa conectada."""
    ql = question.lower()
    ym = date.today().strftime("%Y-%m")
    c = _free_context(db, ctx, True)
    if re.search(r"televis|\bcomprar\b|compra|r\$\s*\d", ql):
        mt = re.search(r"(\d[\d\.]*[,\d]*)", ql.replace("r$", " "))
        if mt:
            raw = mt.group(1).replace(".", "").replace(",", ".")
            try:
                price = Decimal(raw)
                res = simulate_purchase(db, ctx, price, "cash", 1, True)
                return {"answer": f"Compra de R$ {m(price)}: {res['message']} Dinheiro livre estimado do mês: R$ {res['free_money_before']}.",
                        "details": res, "method": "regras determinísticas", "ai": False}
            except Exception:
                pass
    if "gastando mais" in ql or "mais do que recebemos" in ql:
        t = c["totals"]
        out = t["paid"] + t["pending"]
        inc = t["received"] + t["expected"]
        more = out > inc
        return {"answer": f"No mês, as despesas compartilhadas somam R$ {m(out)} e as receitas compartilhadas R$ {m(inc)}. "
                          + ("Vocês estão gastando mais do que entra no espaço compartilhado." if more and inc > 0
                             else "Não há déficit nos lançamentos compartilhados." if inc > 0
                             else "Ainda não há receitas compartilhadas lançadas para comparar."),
                "details": {"expenses": m(out), "income": m(inc)}, "method": "regras determinísticas", "ai": False}
    if "guardar" in ql or "por mês" in ql:
        goals = db.scalars(select(Goal).where(Goal.couple_id == ctx.couple_id)).all()
        lines = []
        for g in goals:
            acc = goal_accumulated(db, g.id)
            if g.deadline:
                from app.services.finance import goal_required_monthly, months_between
                ml = months_between(ym, g.deadline.strftime("%Y-%m"))
                req = goal_required_monthly(g.target_amount, acc, ml)
                lines.append(f"{g.name}: R$ {m(req)}/mês" if req is not None else f"{g.name}: prazo vencido")
            else:
                lines.append(f"{g.name}: defina um prazo para calcular")
        return {"answer": "Para cumprir as metas nos prazos: " + "; ".join(lines) + "." if lines
                else "Vocês ainda não têm metas cadastradas.", "details": {}, "method": "regras determinísticas", "ai": False}
    if "dívida" in ql or "divida" in ql or "priorizar" in ql:
        debts = db.scalars(select(Debt).where(visible(Debt, ctx), Debt.status == "open")).all()
        if not debts:
            return {"answer": "Não há dívidas em aberto cadastradas.", "details": {}, "method": "regras determinísticas", "ai": False}
        top = sorted(debts, key=lambda d: d.interest_rate_monthly, reverse=True)[0]
        return {"answer": f"Priorize a de maior juros: {top.description} ({top.creditor}), {top.interest_rate_monthly}% ao mês, "
                          f"saldo R$ {m(top.balance)}. Mantenha as demais em dia.", "details": {},
                "method": "regras determinísticas", "ai": False}
    if "viaj" in ql:
        goal = db.scalar(select(Goal).where(Goal.couple_id == ctx.couple_id, Goal.kind == "travel"))
        if not goal:
            return {"answer": "Vocês ainda não têm uma meta de viagem. Criem uma em Metas para eu analisar.",
                    "details": {}, "method": "regras determinísticas", "ai": False}
        acc = goal_accumulated(db, goal.id)
        prog = goal_progress(goal.target_amount, acc)
        free = c["free"]
        return {"answer": f"Viagem: acumulado R$ {m(acc)} de R$ {m(goal.target_amount)} ({prog['percent']}%); faltam R$ {m(prog['remaining'])}. "
                          f"Dinheiro livre estimado no mês: R$ {m(free)}. A decisão depende do prazo e das contribuições que vocês combinarem.",
                "details": {}, "method": "regras determinísticas", "ai": False}
    return {"answer": "Posso analisar: viagem, quanto guardar por mês, se estão gastando mais do que recebem, qual dívida priorizar "
                      "ou se uma compra cabe (ex.: “Podemos comprar uma televisão de R$ 2.000?”).",
            "details": {}, "method": "regras determinísticas", "ai": False}
