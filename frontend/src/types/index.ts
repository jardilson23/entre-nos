export type Visibility = "private" | "shared";
export type Member = { id: string; name: string; role: string; is_me: boolean };
export type Me = {
  id: string; name: string; email: string; notification_prefs: Record<string, boolean>;
  my_income_reference: string | null;
  couple: { id: string; name: string; split_mode: "equal" | "proportional"; members: Member[] } | null;
};
export type Category = { id: string; name: string; is_default: boolean };
export type Income = {
  id: string; description: string; kind: string; amount: string; expected_date: string; received_date: string | null;
  status: "expected" | "received"; recurrence: string; visibility: Visibility; owner_id: string; mine: boolean; from_schedule: boolean;
};
export type Salary = { id: string; description: string; amount: string; day_of_month: number; active: boolean; visibility: Visibility };
export type Split = { user_id: string; name: string; amount: string };
export type Expense = {
  id: string; name: string; amount: string; category_id: string | null; category: string | null; due_date: string;
  paid_date: string | null; payment_method: string | null; recurrence: string; status: "pending" | "paid";
  notes: string | null; visibility: Visibility; split_mode: string; owner_id: string; owner_name: string; mine: boolean;
  splits: Split[]; from_recurring: boolean;
};
export type Debt = {
  id: string; description: string; creditor: string; purpose: "house" | "personal" | "travel" | "other";
  original_amount: string; balance: string; installments_total: number; installments_paid: number;
  installments_remaining: number; installment_amount: string; interest_rate_monthly: string; next_due_date: string | null;
  status: "open" | "paid"; visibility: Visibility; owner_name: string; mine: boolean;
  payments: { id: string; amount: string; paid_on: string; paid_by: string }[];
};
export type Goal = {
  id: string; name: string; kind: string; description: string | null; target_amount: string; accumulated: string;
  percent: number; remaining: string; reached: boolean; deadline: string | null; monthly_contribution: string;
  required_monthly: string | null; late: boolean; by_member: { user_id: string; name: string; total: string }[];
  contributions?: { id: string; amount: string; contributed_on: string; user_name: string }[];
};
export type Notification = { id: string; type: string; title: string; body: string; link: string | null; read: boolean; created_at: string };
export type Dashboard = {
  month: string; scope: string; greeting_names: string[];
  summary: Record<"received" | "expected" | "paid" | "pending" | "reserved_for_goals" | "debt_payments" | "debt_open_total" | "budget_balance_estimate", string>;
  cards: {
    house: { paid: string; pending: string }; personal: { paid: string; pending: string };
    debts: { open_total: string; monthly: string; count: number };
    emergency: { accumulated: string; target: string; percent: number } | null;
    travel: { accumulated: string; target: string; percent: number } | null; free_money: string;
  };
  division: { mode_total_shared: string; members: { user_id: string; name: string; share: string; income_reference: string }[] };
  upcoming: Expense[];
  charts: {
    income_vs_expenses: { month: string; income: string; received: string; expenses: string; contributions: string }[];
    expenses_by_category: { name: string; total: string }[];
    goals_evolution: { month: string; contributions: string }[];
    month_comparison: { current: string; previous: string };
    participation: { name: string; share: string }[];
  };
  disclaimer: string;
};
export type Budget = {
  month: string; id: string | null; status: "draft" | "awaiting_approval" | "approved" | "revision_required";
  total_income: string; allocations: { bucket: string; label: string; amount: string; split: Record<string, string>; realized: string | null; over: boolean }[];
  approvals: { user_id: string; name: string }[]; my_approval: boolean; allocated: string; unallocated: string;
  over_allocated: boolean; goals: { id: string; name: string }[]; note: string;
};
export type Lesson = { id: string; slug: string; title: string; description: string; body: string; minutes: number; challenge: string | null; completed: boolean; challenge_done: boolean };
export type CalEvent = { date: string; type: "income" | "expense" | "debt" | "goal"; title: string; amount: string; status: string; mine: boolean };
