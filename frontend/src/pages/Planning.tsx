import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { CreditCard, Plus, Target, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Async, Badge, Disclaimer, Empty, Field, Modal, MonthPicker, PageHeader, Progress, Segmented } from "../components/ui";
import { useAuth } from "../contexts/AuthContext";
import { useAction, useMonth } from "../hooks/useAction";
import { api } from "../services/api";
import { Budget, Debt, Goal } from "../types";
import { dateBR, money, num, todayISO, toDecimal, validMoney } from "../utils/format";

const amountField = z.string().refine(validMoney, "Informe um valor maior que zero.");
const PURPOSE = { house: "Casa", personal: "Pessoal", travel: "Viagem", other: "Outros" } as const;

// ---------------- Dívidas ----------------
const debtSchema = z.object({
  description: z.string().min(1, "Descreva a dívida."), creditor: z.string().min(1, "Informe o credor."),
  purpose: z.enum(["house", "personal", "travel", "other"]), original_amount: amountField, balance: z.string().optional(),
  installments_total: z.coerce.number().int().min(1, "Mínimo 1."), installments_paid: z.coerce.number().int().min(0),
  installment_amount: amountField, interest_rate_monthly: z.string().optional(), next_due_date: z.string().optional(),
  visibility: z.enum(["private", "shared"]),
}).refine((v) => v.installments_paid <= v.installments_total, { path: ["installments_paid"], message: "Não pode exceder o total." });

export function DebtsPage() {
  const [purpose, setPurpose] = useState<"all" | keyof typeof PURPOSE>("all");
  const [open, setOpen] = useState(false);
  const [extra, setExtra] = useState("0");
  const q = useQuery({ queryKey: ["debts", purpose], queryFn: () => api.get<{ debts: Debt[]; total_open_balance: string; monthly_commitment: string }>("/debts", { purpose: purpose === "all" ? undefined : purpose }) });
  const plan = useQuery({ queryKey: ["planner", extra], queryFn: () => api.post<{ total_debt: string; monthly_commitment: string; priority: { id: string; description: string; creditor: string; rate: string; balance: string }[]; current_pace: { months: number; feasible: boolean; payoff_month: string | null; total_interest: string } | null; with_extra: { months: number; payoff_month: string | null; total_interest: string } | null; tips: string[]; disclaimer: string }>("/debts/planner", { extra_monthly: toDecimal(extra || "0") === "0.00" ? "0" : toDecimal(extra) }) });
  const f = useForm<z.infer<typeof debtSchema>>({ resolver: zodResolver(debtSchema), defaultValues: { purpose: "house", visibility: "shared", installments_total: 1, installments_paid: 0 } });
  const create = useAction((v: z.infer<typeof debtSchema>) => api.post("/debts", { ...v, original_amount: toDecimal(v.original_amount), balance: v.balance ? toDecimal(v.balance) : null, installment_amount: toDecimal(v.installment_amount), interest_rate_monthly: v.interest_rate_monthly ? v.interest_rate_monthly.replace(",", ".") : "0", next_due_date: v.next_due_date || null }), { success: "Dívida cadastrada.", onSuccess: () => { setOpen(false); f.reset(); } });
  const pay = useAction((id: string) => api.post(`/debts/${id}/payments`, { paid_on: todayISO() }), { success: "Pagamento registrado e saldo atualizado." });
  const del = useAction((id: string) => api.del(`/debts/${id}`), { success: "Dívida removida." });

  return (
    <div>
      <PageHeader title="Dívidas" subtitle="Separe por finalidade, registre pagamentos e veja o saldo devedor cair. Reserva de emergência não é dívida: fica em Metas." action={<button className="btn-primary" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Nova dívida</button>} />
      <div className="mb-4"><Segmented value={purpose} onChange={setPurpose} options={[{ value: "all", label: "Todas" }, ...Object.entries(PURPOSE).map(([value, label]) => ({ value: value as keyof typeof PURPOSE, label }))]} /></div>
      <Async q={q}>{(d) => (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3"><div className="card !p-4"><p className="text-xs text-ink-soft">Saldo em aberto</p><p className="amount text-xl font-bold">{money(d.total_open_balance)}</p></div><div className="card !p-4"><p className="text-xs text-ink-soft">Compromisso mensal</p><p className="amount text-xl font-bold">{money(d.monthly_commitment)}</p></div></div>
          {d.debts.length === 0 ? <Empty icon={<CreditCard className="h-5 w-5" />} title="Nenhuma dívida cadastrada" text="Se não há dívidas, ótimo. Quando houver, registrem aqui para acompanhar parcelas e saldo." /> : (
            <ul className="space-y-3">{d.debts.map((x) => (
              <li key={x.id} className="card">
                <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-bold">{x.description}</p><p className="text-xs text-ink-soft">{x.creditor} · {PURPOSE[x.purpose]} · resp.: {x.owner_name} {x.visibility === "private" && <Badge>Só minha</Badge>} {x.status === "paid" && <Badge tone="ok">Quitada</Badge>}</p></div><div className="text-right"><p className="text-xs text-ink-soft">Saldo devedor</p><p className="amount text-xl font-bold">{money(x.balance)}</p></div></div>
                <div className="my-3"><Progress value={num(x.original_amount) > 0 ? (1 - num(x.balance) / num(x.original_amount)) * 100 : 100} /></div>
                <p className="text-xs text-ink-soft">{x.installments_paid} de {x.installments_total} parcelas pagas · restam {x.installments_remaining} de {money(x.installment_amount)}{num(x.interest_rate_monthly) > 0 && ` · juros ${x.interest_rate_monthly}% a.m.`}{x.next_due_date && x.status === "open" && ` · próx. vencimento ${dateBR(x.next_due_date)}`}</p>
                <div className="mt-3 flex gap-2">{x.status === "open" && <button className="btn-soft" disabled={pay.isPending} onClick={() => pay.mutate(x.id)}>Registrar pagamento da parcela</button>}<button aria-label="Excluir dívida" className="btn-ghost !p-2" onClick={() => del.mutate(x.id)}><Trash2 className="h-4 w-4" /></button></div>
                {x.payments.length > 0 && <details className="mt-2 text-xs text-ink-soft"><summary className="cursor-pointer font-semibold">Histórico de pagamentos</summary>{x.payments.map((p) => <p key={p.id} className="mt-1">{dateBR(p.paid_on)} · {money(p.amount)} · {p.paid_by}</p>)}</details>}
              </li>))}</ul>)}
        </>)}</Async>
      <div className="card mt-6">
        <h2 className="font-bold">Planejador para sair das dívidas</h2>
        <div className="my-3 flex max-w-xs items-end gap-2"><Field label="Valor extra por mês (R$)">{(id) => <input id={id} inputMode="decimal" className="input" value={extra} onChange={(e) => setExtra(e.target.value)} />}</Field></div>
        <Async q={plan}>{(p) => p.priority.length === 0 ? <p className="text-sm text-ink-soft">Sem dívidas em aberto para simular.</p> : (
          <div className="space-y-3 text-sm">
            <p>Total: <b className="amount">{money(p.total_debt)}</b> · compromissos mensais: <b className="amount">{money(p.monthly_commitment)}</b></p>
            {p.current_pace && <p>No ritmo atual: {p.current_pace.feasible ? <>quitação em <b>{p.current_pace.months} meses</b> ({p.current_pace.payoff_month}), juros estimados de {money(p.current_pace.total_interest)}.</> : "o ritmo atual não quita as dívidas (parcelas menores que os juros)."}</p>}
            {p.with_extra && <p className="rounded-xl bg-brand-50 p-3 text-brand">Com o extra: <b>{p.with_extra.months} meses</b> ({p.with_extra.payoff_month}), juros de {money(p.with_extra.total_interest)}.</p>}
            <div><p className="mb-1 font-semibold">Ordem sugerida (maiores juros primeiro)</p><ol className="list-decimal space-y-1 pl-5">{p.priority.map((x) => <li key={x.id}>{x.description} ({x.creditor}) · {x.rate}% a.m. · {money(x.balance)}</li>)}</ol></div>
            <ul className="list-disc space-y-1 pl-5 text-ink-soft">{p.tips.map((t) => <li key={t}>{t}</li>)}</ul>
            <Disclaimer>{p.disclaimer}</Disclaimer>
          </div>)}</Async>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Nova dívida">
        <form className="space-y-3" noValidate onSubmit={f.handleSubmit((v) => create.mutate(v))}>
          <Field label="Descrição" error={f.formState.errors.description?.message}>{(id) => <input id={id} className="input" {...f.register("description")} />}</Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Credor" error={f.formState.errors.creditor?.message}>{(id) => <input id={id} className="input" {...f.register("creditor")} />}</Field><Field label="Finalidade">{(id) => <select id={id} className="input" {...f.register("purpose")}>{Object.entries(PURPOSE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}</Field></div>
          <div className="grid grid-cols-2 gap-3"><Field label="Valor original (R$)" error={f.formState.errors.original_amount?.message}>{(id) => <input id={id} inputMode="decimal" className="input" {...f.register("original_amount")} />}</Field><Field label="Saldo atual (R$)" hint="Vazio = valor original">{(id) => <input id={id} inputMode="decimal" className="input" {...f.register("balance")} />}</Field></div>
          <div className="grid grid-cols-3 gap-3"><Field label="Parcelas" error={f.formState.errors.installments_total?.message as string}>{(id) => <input id={id} inputMode="numeric" className="input" {...f.register("installments_total")} />}</Field><Field label="Pagas" error={f.formState.errors.installments_paid?.message as string}>{(id) => <input id={id} inputMode="numeric" className="input" {...f.register("installments_paid")} />}</Field><Field label="Valor (R$)" error={f.formState.errors.installment_amount?.message}>{(id) => <input id={id} inputMode="decimal" className="input" {...f.register("installment_amount")} />}</Field></div>
          <div className="grid grid-cols-2 gap-3"><Field label="Juros ao mês (%)">{(id) => <input id={id} inputMode="decimal" className="input" {...f.register("interest_rate_monthly")} />}</Field><Field label="Próx. vencimento">{(id) => <input id={id} type="date" className="input" {...f.register("next_due_date")} />}</Field></div>
          <Field label="Visibilidade">{(id) => <select id={id} className="input" {...f.register("visibility")}><option value="shared">Compartilhada</option><option value="private">Só minha</option></select>}</Field>
          <button className="btn-primary w-full" disabled={create.isPending}>Salvar dívida</button>
        </form>
      </Modal>
    </div>
  );
}

// ---------------- Metas ----------------
const goalSchema = z.object({ name: z.string().min(2, "Dê um nome à meta."), kind: z.string(), target_amount: amountField, deadline: z.string().optional(), monthly_contribution: z.string().optional(), description: z.string().optional() });
const KINDS: Record<string, string> = { travel: "Viagem", emergency: "Reserva de emergência", house: "Casa própria", wedding: "Casamento", vehicle: "Veículo", other: "Outro objetivo" };

export function GoalsPage() {
  const [open, setOpen] = useState(false);
  const [contrib, setContrib] = useState<Goal | null>(null);
  const [amount, setAmount] = useState("");
  const [detail, setDetail] = useState<string | null>(null);
  const q = useQuery({ queryKey: ["goals"], queryFn: () => api.get<Goal[]>("/goals") });
  const det = useQuery({ queryKey: ["goal", detail], queryFn: () => api.get<Goal>(`/goals/${detail}`), enabled: !!detail });
  const f = useForm<z.infer<typeof goalSchema>>({ resolver: zodResolver(goalSchema), defaultValues: { kind: "travel" } });
  const create = useAction((v: z.infer<typeof goalSchema>) => api.post("/goals", { name: v.name, kind: v.kind, description: v.description || null, target_amount: toDecimal(v.target_amount), deadline: v.deadline || null, monthly_contribution: v.monthly_contribution ? toDecimal(v.monthly_contribution) : "0" }), { success: "Meta criada.", onSuccess: () => { setOpen(false); f.reset(); } });
  const add = useAction((p: { id: string; amount: string }) => api.post(`/goals/${p.id}/contributions`, { amount: toDecimal(p.amount), contributed_on: todayISO() }), { success: "Contribuição registrada.", onSuccess: () => { setContrib(null); setAmount(""); } });
  const del = useAction((id: string) => api.del(`/goals/${id}`), { success: "Meta removida." });
  return (
    <div>
      <PageHeader title="Metas" subtitle="Valores reservados no planejamento de vocês. O app não movimenta dinheiro real." action={<button className="btn-primary" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Nova meta</button>} />
      <Async q={q}>{(goals) => goals.length === 0 ? <Empty icon={<Target className="h-5 w-5" />} title="Nenhuma meta ainda" text="Comecem pela reserva de emergência ou pela viagem dos sonhos." action={<button className="btn-primary" onClick={() => setOpen(true)}>Criar meta</button>} /> : (
        <div className="grid gap-4 md:grid-cols-2">{goals.map((g) => (
          <div key={g.id} className="card">
            <div className="flex items-start justify-between gap-2"><div><p className="font-bold">{g.name}</p><p className="text-xs text-ink-soft">{KINDS[g.kind] ?? g.kind}{g.deadline && ` · até ${dateBR(g.deadline)}`}</p></div>{g.reached ? <Badge tone="ok">Atingida</Badge> : g.late ? <Badge tone="danger">Atrasada</Badge> : <Badge tone="gold">{g.percent}%</Badge>}</div>
            <p className="amount mt-3 text-2xl font-bold">{money(g.accumulated)} <span className="text-sm font-medium text-ink-soft">de {money(g.target_amount)}</span></p>
            <div className="my-3"><Progress value={g.percent} tone={g.reached ? "brand" : "gold"} /></div>
            <p className="text-xs text-ink-soft">Faltam {money(g.remaining)}{g.required_monthly && ` · para o prazo: ${money(g.required_monthly)}/mês`}{num(g.monthly_contribution) > 0 && ` · planejado: ${money(g.monthly_contribution)}/mês`}</p>
            {g.by_member.length > 0 && <p className="mt-1 text-xs text-ink-soft">{g.by_member.map((m) => `${m.name.split(" ")[0]}: ${money(m.total)}`).join(" · ")}</p>}
            <div className="mt-4 flex gap-2"><button className="btn-soft" onClick={() => setContrib(g)}>Contribuir</button><button className="btn-ghost" onClick={() => setDetail(g.id)}>Histórico</button><button aria-label="Excluir meta" className="btn-ghost !p-2" onClick={() => del.mutate(g.id)}><Trash2 className="h-4 w-4" /></button></div>
          </div>))}</div>)}</Async>
      <Modal open={!!contrib} onClose={() => setContrib(null)} title={`Contribuir: ${contrib?.name ?? ""}`}>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (contrib && validMoney(amount)) add.mutate({ id: contrib.id, amount }); }}>
          <Field label="Valor (R$)">{(id) => <input id={id} inputMode="decimal" autoFocus className="input" value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field>
          <p className="text-xs text-ink-soft">Registra uma reserva no planejamento. Não é uma despesa nem uma transferência bancária.</p>
          <button className="btn-primary w-full" disabled={!validMoney(amount) || add.isPending}>Registrar contribuição</button>
        </form>
      </Modal>
      <Modal open={!!detail} onClose={() => setDetail(null)} title="Histórico de contribuições">
        <Async q={det}>{(g) => g.contributions && g.contributions.length ? <ul className="divide-y divide-ink/5">{g.contributions.map((c) => <li key={c.id} className="flex justify-between py-2.5 text-sm"><span>{c.user_name} · {dateBR(c.contributed_on)}</span><span className="amount font-semibold">{money(c.amount)}</span></li>)}</ul> : <p className="py-6 text-center text-sm text-ink-soft">Nenhuma contribuição ainda.</p>}</Async>
      </Modal>
      <Modal open={open} onClose={() => setOpen(false)} title="Nova meta">
        <form className="space-y-3" noValidate onSubmit={f.handleSubmit((v) => create.mutate(v))}>
          <Field label="Nome" error={f.formState.errors.name?.message}>{(id) => <input id={id} className="input" {...f.register("name")} />}</Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Tipo">{(id) => <select id={id} className="input" {...f.register("kind")}>{Object.entries(KINDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}</Field><Field label="Valor desejado (R$)" error={f.formState.errors.target_amount?.message}>{(id) => <input id={id} inputMode="decimal" className="input" {...f.register("target_amount")} />}</Field></div>
          <div className="grid grid-cols-2 gap-3"><Field label="Prazo">{(id) => <input id={id} type="date" className="input" {...f.register("deadline")} />}</Field><Field label="Contribuição mensal (R$)">{(id) => <input id={id} inputMode="decimal" className="input" {...f.register("monthly_contribution")} />}</Field></div>
          <Field label="Descrição">{(id) => <textarea id={id} rows={2} className="input" {...f.register("description")} />}</Field>
          <button className="btn-primary w-full" disabled={create.isPending}>Salvar meta</button>
        </form>
      </Modal>
    </div>
  );
}

// ---------------- Planejamento mensal ----------------
const DEFAULTS = [["house", "Casa"], ["personal", "Despesas pessoais"], ["debts", "Dívidas"], ["emergency", "Reserva de emergência"], ["travel", "Viagem"], ["free", "Dinheiro livre"]];
const STATUS: Record<Budget["status"], { label: string; tone: "neutral" | "warn" | "ok" | "danger" }> = { draft: { label: "Rascunho", tone: "neutral" }, awaiting_approval: { label: "Aguardando aprovação", tone: "warn" }, approved: { label: "Aprovado", tone: "ok" }, revision_required: { label: "Revisão necessária", tone: "danger" } };
type Row = { bucket: string; label: string; amount: string; split: Record<string, string> };

export function BudgetPage() {
  const { me } = useAuth();
  const members = me?.couple?.members ?? [];
  const [ym, setYm] = useMonth();
  const q = useQuery({ queryKey: ["budget", ym], queryFn: () => api.get<Budget>("/budgets", { month: ym }) });
  const hist = useQuery({ queryKey: ["budget-history"], queryFn: () => api.get<{ month: string; status: Budget["status"]; total_income: string; allocated: string }[]>("/budgets/history") });
  const [total, setTotal] = useState("0");
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    if (!q.data) return;
    setTotal(q.data.total_income);
    setRows(q.data.allocations.length ? q.data.allocations.map((a) => ({ bucket: a.bucket, label: a.label, amount: a.amount, split: a.split })) : DEFAULTS.map(([bucket, label]) => ({ bucket, label, amount: "0.00", split: {} })));
  }, [q.data]);
  const sumAlloc = rows.reduce((s, r) => s + (Number(toDecimal(r.amount || "0")) || 0), 0);
  const unalloc = (Number(toDecimal(total || "0")) || 0) - sumAlloc;
  const save = useAction(() => api.put<Budget>("/budgets", { total_income: toDecimal(total || "0"), allocations: rows.map((r) => ({ bucket: r.bucket, label: r.label, amount: toDecimal(r.amount || "0"), split: Object.fromEntries(Object.entries(r.split).filter(([, v]) => v !== "").map(([k, v]) => [k, toDecimal(v)])) })) }, { month: ym }), { success: "Planejamento salvo." });
  const act = useAction((a: "submit" | "approve" | "request-revision") => api.post(`/budgets/${a}`, {}, { month: ym }), { success: "Planejamento atualizado." });
  const addGoal = (g: { id: string; name: string }) => !rows.some((r) => r.bucket === `goal:${g.id}`) && setRows([...rows, { bucket: `goal:${g.id}`, label: `Meta: ${g.name}`, amount: "0.00", split: {} }]);
  return (
    <div>
      <PageHeader title="Planejamento mensal" subtitle="Distribuam a renda do mês. Valores planejados não são gastos: o realizado aparece ao lado." action={<MonthPicker value={ym} onChange={setYm} />} />
      <Async q={q}>{(b) => (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3"><Badge tone={STATUS[b.status].tone}>{STATUS[b.status].label}</Badge>{b.approvals.length > 0 && <span className="text-xs text-ink-soft">Aprovado por: {b.approvals.map((a) => a.name.split(" ")[0]).join(", ")}</span>}{b.status === "approved" && <span className="text-xs text-ink-soft">Alterar exige nova aprovação.</span>}</div>
          <div className="card">
            <div className="mb-4 max-w-xs"><Field label="Renda total do mês (R$)">{(id) => <input id={id} inputMode="decimal" className="input" value={total} onChange={(e) => setTotal(e.target.value)} />}</Field></div>
            <div className="space-y-3">{rows.map((r, i) => {
              const server = b.allocations.find((a) => a.bucket === r.bucket);
              return (
                <div key={r.bucket} className="rounded-xl border border-ink/10 p-3">
                  <div className="flex flex-wrap items-center gap-3"><label htmlFor={`a-${i}`} className="min-w-0 flex-1 text-sm font-semibold">{r.label}</label>
                    {server?.realized != null && <span className={`text-xs ${server.over ? "font-semibold text-danger" : "text-ink-soft"}`}>Realizado: {money(server.realized)}{server.over && " (acima do planejado)"}</span>}
                    <input id={`a-${i}`} inputMode="decimal" aria-label={`Valor de ${r.label}`} className="input !w-32" value={r.amount} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, amount: e.target.value } : x))} />
                    {r.bucket.startsWith("goal:") && <button aria-label="Remover linha" className="btn-ghost !p-2" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>}</div>
                  {members.length > 1 && <div className="mt-2 flex flex-wrap gap-2">{members.map((m) => <label key={m.id} className="flex items-center gap-1.5 text-xs text-ink-soft">{m.name.split(" ")[0]}<input inputMode="decimal" aria-label={`Contribuição de ${m.name.split(" ")[0]} em ${r.label}`} className="input !w-24 !py-1.5" value={r.split[m.id] ?? ""} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, split: { ...x.split, [m.id]: e.target.value } } : x))} /></label>)}</div>}
                </div>);
            })}</div>
            {b.goals.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{b.goals.map((g) => <button key={g.id} className="btn-ghost border border-ink/10 !py-1.5 text-xs" onClick={() => addGoal(g)}>+ Meta: {g.name}</button>)}</div>}
            <div className={`mt-5 rounded-xl p-3 text-sm font-semibold ${unalloc < 0 ? "bg-danger-soft text-danger" : "bg-brand-50 text-brand"}`}>{unalloc < 0 ? `Distribuído acima da renda em ${money(Math.abs(unalloc))}` : `Ainda não destinado: ${money(unalloc)}`}</div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button className="btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>Salvar planejamento</button>
              {(b.status === "draft" || b.status === "revision_required") && b.id && <button className="btn-soft" onClick={() => act.mutate("submit")}>Enviar para aprovação</button>}
              {b.status === "awaiting_approval" && !b.my_approval && <button className="btn-soft" onClick={() => act.mutate("approve")}>Aprovar</button>}
              {(b.status === "awaiting_approval" || b.status === "approved") && <button className="btn-ghost" onClick={() => act.mutate("request-revision")}>Pedir revisão</button>}
            </div>
          </div>
          <div className="mt-4"><Disclaimer>{b.note}</Disclaimer></div>
        </>)}</Async>
      <Async q={hist}>{(h) => h.length > 0 && <div className="card mt-6"><h2 className="mb-2 font-bold">Histórico mensal</h2>{h.map((x) => <div key={x.month} className="flex items-center justify-between border-t border-ink/5 py-2 text-sm first:border-0"><span>{x.month}</span><span className="text-ink-soft">{money(x.allocated)} de {money(x.total_income)}</span><Badge tone={STATUS[x.status].tone}>{STATUS[x.status].label}</Badge></div>)}</div>}</Async>
    </div>
  );
}
