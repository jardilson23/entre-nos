import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";
import App from "../App";
import { ToastProvider } from "../components/ui";
import { AuthProvider } from "../contexts/AuthContext";

type Handler = unknown | ((body: unknown, url: string) => unknown);
export type Routes = Record<string, Handler | { status: number; body: unknown }>;

/** fetch falso: "GET /dashboard" -> resposta. Devolve as chamadas feitas. */
export function mockApi(routes: Routes) {
  const calls: { key: string; body?: unknown }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const path = String(url).replace(/^\/api\/v1/, "").split("?")[0];
    const key = `${init?.method ?? "GET"} ${path}`;
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ key, body });
    const h = routes[key];
    if (h === undefined) return new Response(JSON.stringify({ detail: `sem mock para ${key}` }), { status: 404 });
    const val = typeof h === "function" ? (h as (b: unknown, u: string) => unknown)(body, String(url)) : h;
    if (val && typeof val === "object" && "status" in val && "body" in val) return new Response(JSON.stringify((val as { body: unknown }).body), { status: (val as { status: number }).status });
    return new Response(JSON.stringify(val), { status: 200 });
  }));
  return calls;
}

export function renderApp(route = "/") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[route]}>
        <ToastProvider><AuthProvider><App /></AuthProvider></ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

export const ME = {
  id: "u1", name: "José Silva", email: "j@x.com", notification_prefs: {}, my_income_reference: "4000.00",
  couple: { id: "c1", name: "Nosso espaço", split_mode: "proportional", members: [{ id: "u1", name: "José Silva", role: "owner", is_me: true }, { id: "u2", name: "Ana Souza", role: "member", is_me: false }] },
};

export const DASH = {
  month: "2026-12", scope: "couple", greeting_names: ["José Silva", "Ana Souza"],
  summary: { received: "4000.00", expected: "2000.00", paid: "1200.00", pending: "900.00", reserved_for_goals: "350.00", debt_payments: "0.00", debt_open_total: "1600.00", budget_balance_estimate: "3550.00" },
  cards: { house: { paid: "1200.00", pending: "900.00" }, personal: { paid: "0.00", pending: "0.00" }, debts: { open_total: "1600.00", monthly: "200.00", count: 1 }, emergency: { accumulated: "3000.00", target: "12000.00", percent: 25 }, travel: { accumulated: "2400.00", target: "6000.00", percent: 40 }, free_money: "3550.00" },
  division: { mode_total_shared: "2100.00", members: [{ user_id: "u1", name: "José Silva", share: "1400.00", income_reference: "4000.00" }, { user_id: "u2", name: "Ana Souza", share: "700.00", income_reference: "2000.00" }] },
  upcoming: [{ id: "e1", name: "Aluguel", amount: "1200.00", due_date: "2099-01-05", owner_name: "José Silva", status: "pending", visibility: "shared", splits: [], mine: true, owner_id: "u1", category: null, category_id: null, paid_date: null, payment_method: null, recurrence: "none", notes: null, split_mode: "equal", from_recurring: false }],
  charts: { income_vs_expenses: [{ month: "2026-12", income: "6000.00", received: "4000.00", expenses: "2100.00", contributions: "0.00" }, { month: "2026-11", income: "0.00", received: "0.00", expenses: "0.00", contributions: "0.00" }], expenses_by_category: [{ name: "Moradia", total: "1200.00" }], goals_evolution: [{ month: "2026-12", contributions: "350.00" }], month_comparison: { current: "2100.00", previous: "0.00" }, participation: [] },
  disclaimer: "Saldo orçamentário estimado a partir dos lançamentos; não é saldo bancário.",
};
