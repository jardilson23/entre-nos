import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { Check, Plus, Receipt, Repeat, Trash2, TrendingUp } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Async, Badge, Disclaimer, Empty, Field, Modal, MonthPicker, PageHeader, Segmented, Visibility } from "../components/ui";
import { useAuth } from "../contexts/AuthContext";
import { useAction, useMonth } from "../hooks/useAction";
import { api } from "../services/api";
import { Category, Expense, Income, Salary } from "../types";
import { dateBR, money, todayISO, toDecimal, validMoney } from "../utils/format";

const amountField = z.string().refine(validMoney, "Informe um valor maior que zero.");

// ---------------- Receitas ----------------
const incomeSchema = z.object({
  description: z.string().min(1, "Descreva a receita."), kind: z.string(), amount: amountField,
  expected_date: z.string().min(1, "Informe a data."), visibility: z.enum(["private", "shared"]), recurrence: z.enum(["none", "monthly", "weekly"]),
});
const salarySchema = z.object({ amount: amountField, day_of_month: z.coerce.number().int().min(1, "1 a 31").max(31, "1 a 31"), visibility: z.enum(["private", "shared"]) });

export function IncomesPage() {
  const [ym, setYm] = useMonth();
  const [scope, setScope] = useState<"all" | "mine" | "shared">("all");
  const [open, setOpen] = useState(false);
  const [salOpen, setSalOpen] = useState(false);
  const list = useQuery({ queryKey: ["incomes", ym, scope], queryFn: () => api.get<Income[]>("/incomes", { month: ym, scope }) });
  const sal = useQuery({ queryKey: ["salaries"], queryFn: () => api.get<Salary[]>("/salary-schedules") });
  const confirm = useAction((id: string) => api.post(`/incomes/${id}/confirm`, { received_date: todayISO() }), { success: "Recebimento confirmado." });
  const del = useAction((id: string) => api.del(`/incomes/${id}`), { success: "Receita removida." });
  const delSal = useAction((id: string) => api.del(`/salary-schedules/${id}`), { success: "Salário recorrente removido." });
  const f = useForm<z.infer<typeof incomeSchema>>({ resolver: zodResolver(incomeSchema), defaultValues: { kind: "other", visibility: "private", recurrence: "none", expected_date: todayISO() } });
  const create = useAction((v: z.infer<typeof incomeSchema>) => api.post("/incomes", { ...v, amount: toDecimal(v.amount) }), { success: "Receita cadastrada.", onSuccess: () => { setOpen(false); f.reset(); } });
  const s = useForm<z.infer<typeof salarySchema>>({ resolver: zodResolver(salarySchema), defaultValues: { visibility: "private" } });
  const createSal = useAction((v: z.infer<typeof salarySchema>) => api.post("/salary-schedules", { ...v, amount: toDecimal(v.amount) }), { success: "Salário recorrente criado.", onSuccess: () => { setSalOpen(false); s.reset(); } });

  return (
    <div>
      <PageHeader title="Receitas" subtitle="Salários e rendas. A data prevista não significa recebido: vocês confirmam quando o dinheiro chegar."
        action={<div className="flex gap-2"><button className="btn-soft" onClick={() => setSalOpen(true)}><Repeat className="h-4 w-4" /> Salário recorrente</button><button className="btn-primary" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Nova receita</button></div>} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Segmented value={scope} onChange={setScope} options={[{ value: "all", label: "Todas" }, { value: "mine", label: "Minhas" }, { value: "shared", label: "Compartilhadas" }]} />
        <MonthPicker value={ym} onChange={setYm} />
      </div>
      <Async q={list}>
        {(rows) => rows.length === 0 ? <Empty icon={<TrendingUp className="h-5 w-5" />} title="Nenhuma receita neste mês" text="Cadastrem um salário recorrente para gerar o lançamento previsto todo mês." action={<button className="btn-primary" onClick={() => setSalOpen(true)}>Cadastrar salário</button>} /> : (
          <ul className="space-y-2.5">
            {rows.map((i) => (
              <li key={i.id} className="card flex flex-wrap items-center gap-3 !p-4">
                <div className="min-w-0 flex-1"><p className="font-semibold">{i.description}</p><p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-soft">Previsto {dateBR(i.expected_date)} · <Visibility value={i.visibility} />{i.from_schedule && <Badge>Recorrente</Badge>}{!i.mine && <Badge>Do parceiro</Badge>}</p></div>
                <span className="amount text-lg font-bold text-brand-600">{money(i.amount)}</span>
                {i.status === "received" ? <Badge tone="ok">Recebida em {dateBR(i.received_date)}</Badge> : i.mine ? <button className="btn-soft" disabled={confirm.isPending} onClick={() => confirm.mutate(i.id)}><Check className="h-4 w-4" /> Confirmar recebimento</button> : <Badge tone="warn">Prevista</Badge>}
                {i.mine && i.status === "expected" && <button aria-label="Excluir receita" className="btn-ghost !p-2" onClick={() => del.mutate(i.id)}><Trash2 className="h-4 w-4" /></button>}
              </li>
            ))}
          </ul>
        )}
      </Async>
      <Async q={sal}>{(rows) => rows.length > 0 && (
        <div className="card mt-6"><h2 className="mb-3 font-bold">Meus salários recorrentes</h2>
          {rows.map((r) => <div key={r.id} className="flex items-center justify-between border-t border-ink/5 py-2.5 first:border-0"><div><p className="text-sm font-semibold">{r.description} · {money(r.amount)}</p><p className="text-xs text-ink-soft">Todo dia {r.day_of_month} · {r.visibility === "shared" ? "visível ao casal" : "só meu"}</p></div><button aria-label="Remover salário recorrente" className="btn-ghost !p-2" onClick={() => delSal.mutate(r.id)}><Trash2 className="h-4 w-4" /></button></div>)}
        </div>)}</Async>

      <Modal open={open} onClose={() => setOpen(false)} title="Nova receita">
        <form className="space-y-4" noValidate onSubmit={f.handleSubmit((v) => create.mutate(v))}>
          <Field label="Descrição" error={f.formState.errors.description?.message}>{(id) => <input id={id} className="input" {...f.register("description")} />}</Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Valor (R$)" error={f.formState.errors.amount?.message}>{(id) => <input id={id} inputMode="decimal" className="input" {...f.register("amount")} />}</Field>
            <Field label="Data prevista" error={f.formState.errors.expected_date?.message}>{(id) => <input id={id} type="date" className="input" {...f.register("expected_date")} />}</Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tipo">{(id) => <select id={id} className="input" {...f.register("kind")}><option value="salary">Salário</option><option value="freelance">Freelancer</option><option value="commission">Comissão</option><option value="extra">Renda extra</option><option value="other">Outra</option></select>}</Field>
            <Field label="Visibilidade">{(id) => <select id={id} className="input" {...f.register("visibility")}><option value="private">Só minha</option><option value="shared">Compartilhada</option></select>}</Field>
          </div>
          <button className="btn-primary w-full" disabled={create.isPending}>Salvar receita</button>
        </form>
      </Modal>
      <Modal open={salOpen} onClose={() => setSalOpen(false)} title="Salário recorrente">
        <form className="space-y-4" noValidate onSubmit={s.handleSubmit((v) => createSal.mutate(v))}>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Valor (R$)" error={s.formState.errors.amount?.message}>{(id) => <input id={id} inputMode="decimal" className="input" {...s.register("amount")} />}</Field>
            <Field label="Dia do recebimento" error={s.formState.errors.day_of_month?.message as string}>{(id) => <input id={id} inputMode="numeric" className="input" {...s.register("day_of_month")} />}</Field>
          </div>
          <Field label="Quem vê este salário?">{(id) => <select id={id} className="input" {...s.register("visibility")}><option value="private">Só eu</option><option value="shared">Casal (aparece no painel compartilhado)</option></select>}</Field>
          <p className="text-xs text-ink-soft">Todo mês o app cria o lançamento previsto e lembra você. O valor só conta como recebido depois da sua confirmação.</p>
          <button className="btn-primary w-full" disabled={createSal.isPending}>Salvar salário</button>
        </form>
      </Modal>
    </div>
  );
}

// ---------------- Despesas ----------------
const expSchema = z.object({
  name: z.string().min(1, "Dê um nome à despesa."), amount: amountField, category_id: z.string().optional(),
  due_date: z.string().min(1, "Informe o vencimento."), payment_method: z.string().optional(), notes: z.string().optional(),
  visibility: z.enum(["private", "shared"]), split_mode: z.enum(["equal", "proportional", "custom"]), payer_id: z.string().optional(),
  custom_a: z.string().optional(), custom_b: z.string().optional(),
});
type ExpForm = z.infer<typeof expSchema>;

export function ExpensesPage() {
  const { me } = useAuth();
  const [ym, setYm] = useMonth();
  const [scope, setScope] = useState<"all" | "shared" | "private">("all");
  const [open, setOpen] = useState(false);
  const members = me?.couple?.members ?? [];
  const list = useQuery({ queryKey: ["expenses", ym, scope], queryFn: () => api.get<Expense[]>("/expenses", { month: ym, scope }) });
  const cats = useQuery({ queryKey: ["categories"], queryFn: () => api.get<Category[]>("/categories") });
  const f = useForm<ExpForm>({ resolver: zodResolver(expSchema), defaultValues: { visibility: "shared", split_mode: me?.couple?.split_mode ?? "equal", due_date: todayISO(), payer_id: me?.id } });
  const vis = f.watch("visibility");
  const mode = f.watch("split_mode");
  const pay = useAction((id: string) => api.post(`/expenses/${id}/pay`, { paid_date: todayISO() }), { success: "Pagamento registrado." });
  const del = useAction((id: string) => api.del(`/expenses/${id}`), { success: "Despesa removida." });
  const [newCat, setNewCat] = useState("");
  const addCat = useAction((name: string) => api.post("/categories", { name }), { success: "Categoria criada.", onSuccess: () => setNewCat("") });
  const create = useAction((v: ExpForm) => {
    const amount = toDecimal(v.amount);
    const custom = v.visibility === "shared" && v.split_mode === "custom" ? { [members[0].id]: toDecimal(v.custom_a || "0"), [members[1]?.id ?? members[0].id]: toDecimal(v.custom_b || "0") } : undefined;
    return api.post("/expenses", { name: v.name, amount, category_id: v.category_id || null, due_date: v.due_date, payment_method: v.payment_method || null, notes: v.notes || null, visibility: v.visibility, split_mode: v.visibility === "shared" ? v.split_mode : "equal", payer_id: v.visibility === "shared" ? v.payer_id : undefined, custom_split: custom });
  }, { success: "Despesa cadastrada.", onSuccess: () => { setOpen(false); f.reset(); } });

  return (
    <div>
      <PageHeader title="Despesas" subtitle="Individuais ficam só com você. Compartilhadas são divididas entre vocês."
        action={<button className="btn-primary" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Nova despesa</button>} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Segmented value={scope} onChange={setScope} options={[{ value: "all", label: "Todas" }, { value: "shared", label: "Compartilhadas" }, { value: "private", label: "Individuais" }]} />
        <MonthPicker value={ym} onChange={setYm} />
      </div>
      <Async q={list}>
        {(rows) => rows.length === 0 ? <Empty icon={<Receipt className="h-5 w-5" />} title="Nenhuma despesa neste mês" text="Registrem a primeira conta da casa para ver a divisão entre vocês." action={<button className="btn-primary" onClick={() => setOpen(true)}>Nova despesa</button>} /> : (
          <ul className="space-y-2.5">
            {rows.map((e) => {
              const late = e.status === "pending" && e.due_date < todayISO();
              return (
                <li key={e.id} className="card !p-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="min-w-0 flex-1"><p className="font-semibold">{e.name}</p><p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-soft">{e.category ?? "Sem categoria"} · vence {dateBR(e.due_date)} · resp.: {e.owner_name}<Visibility value={e.visibility} />{late && <Badge tone="danger">Atrasada</Badge>}{e.from_recurring && <Badge>Recorrente</Badge>}</p></div>
                    <span className="amount text-lg font-bold">{money(e.amount)}</span>
                    {e.status === "paid" ? <Badge tone="ok">Paga em {dateBR(e.paid_date)}</Badge> : <button className="btn-soft" disabled={pay.isPending} onClick={() => pay.mutate(e.id)}><Check className="h-4 w-4" /> Registrar pagamento</button>}
                    <button aria-label="Excluir despesa" className="btn-ghost !p-2" onClick={() => del.mutate(e.id)}><Trash2 className="h-4 w-4" /></button>
                  </div>
                  {e.visibility === "shared" && e.splits.length > 0 && <p className="mt-2 text-xs text-ink-soft">Divisão ({e.split_mode === "equal" ? "50/50" : e.split_mode === "proportional" ? "proporcional à renda" : "personalizada"}): {e.splits.map((s) => `${s.name.split(" ")[0]} ${money(s.amount)}`).join(" · ")}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </Async>
      <RecurringBox />
      <Modal open={open} onClose={() => setOpen(false)} title="Nova despesa">
        <form className="space-y-4" noValidate onSubmit={f.handleSubmit((v) => create.mutate(v))}>
          <Field label="Nome" error={f.formState.errors.name?.message}>{(id) => <input id={id} className="input" {...f.register("name")} />}</Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Valor (R$)" error={f.formState.errors.amount?.message}>{(id) => <input id={id} inputMode="decimal" className="input" {...f.register("amount")} />}</Field>
            <Field label="Vencimento" error={f.formState.errors.due_date?.message}>{(id) => <input id={id} type="date" className="input" {...f.register("due_date")} />}</Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Categoria">{(id) => <select id={id} className="input" {...f.register("category_id")}><option value="">Sem categoria</option>{cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Field>
            <Field label="Forma de pagamento">{(id) => <select id={id} className="input" {...f.register("payment_method")}><option value="">—</option><option>Pix</option><option>Cartão de crédito</option><option>Cartão de débito</option><option>Boleto</option><option>Dinheiro</option></select>}</Field>
          </div>
          <div className="flex gap-2"><input aria-label="Nova categoria" placeholder="Nova categoria" className="input" value={newCat} onChange={(e) => setNewCat(e.target.value)} /><button type="button" className="btn-soft shrink-0" disabled={newCat.trim().length < 2} onClick={() => addCat.mutate(newCat.trim())}>Criar</button></div>
          <Field label="Tipo">{(id) => <select id={id} className="input" {...f.register("visibility")}><option value="shared">Compartilhada</option><option value="private">Individual (só minha)</option></select>}</Field>
          {vis === "shared" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Quem paga">{(id) => <select id={id} className="input" {...f.register("payer_id")}>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>}</Field>
                <Field label="Divisão">{(id) => <select id={id} className="input" {...f.register("split_mode")}><option value="equal">50/50</option><option value="proportional">Proporcional à renda</option><option value="custom">Personalizada</option></select>}</Field>
              </div>
              {mode === "custom" && members.length === 2 && (
                <div className="grid grid-cols-2 gap-3">
                  <Field label={`Parte de ${members[0].name.split(" ")[0]}`}>{(id) => <input id={id} inputMode="decimal" className="input" {...f.register("custom_a")} />}</Field>
                  <Field label={`Parte de ${members[1].name.split(" ")[0]}`}>{(id) => <input id={id} inputMode="decimal" className="input" {...f.register("custom_b")} />}</Field>
                </div>
              )}
              {mode === "custom" && members.length < 2 && <p className="text-xs text-ink-soft">A divisão personalizada precisa dos dois integrantes no espaço.</p>}
            </>
          )}
          <Field label="Observações">{(id) => <textarea id={id} rows={2} className="input" {...f.register("notes")} />}</Field>
          <button className="btn-primary w-full" disabled={create.isPending}>Salvar despesa</button>
        </form>
      </Modal>
    </div>
  );
}

function RecurringBox() {
  const rec = useQuery({ queryKey: ["recurring"], queryFn: () => api.get<{ id: string; name: string; amount: string; day_of_month: number }[]>("/recurring") });
  const sug = useQuery({ queryKey: ["recurring-sug"], queryFn: () => api.get<{ name: string; amount: string; day_of_month: number; visibility: string; category_id: string | null; occurrences: number }[]>("/recurring/suggestions") });
  const gen = useAction(() => api.post<{ created: number; skipped: number }>("/recurring/generate"), { onSuccess: () => undefined });
  const toast = gen;
  const make = useAction((s: { name: string; amount: string; day_of_month: number; visibility: string; category_id: string | null }) => api.post("/recurring", { name: s.name, amount: s.amount, day_of_month: s.day_of_month, visibility: s.visibility, category_id: s.category_id }), { success: "Gasto recorrente criado." });
  const del = useAction((id: string) => api.del(`/recurring/${id}`), { success: "Recorrência removida." });
  const [msg, setMsg] = useState("");
  if (!rec.data?.length && !sug.data?.length) return null;
  return (
    <div className="card mt-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">Gastos recorrentes</h2>
        {!!rec.data?.length && <button className="btn-soft" disabled={gen.isPending} onClick={async () => { const r = await gen.mutateAsync(); setMsg(`${r.created} lançamento(s) criado(s), ${r.skipped} já existiam neste mês.`); }}><Repeat className="h-4 w-4" /> Gerar lançamentos do mês</button>}</div>
      {msg && <p role="status" className="mb-2 text-xs text-brand-600">{msg}</p>}
      {rec.data?.map((r) => <div key={r.id} className="flex items-center justify-between border-t border-ink/5 py-2 text-sm first:border-0"><span>{r.name} · {money(r.amount)} · dia {r.day_of_month}</span><button aria-label="Remover recorrência" className="btn-ghost !p-2" onClick={() => del.mutate(r.id)}><Trash2 className="h-4 w-4" /></button></div>)}
      {!!sug.data?.length && <div className="mt-3 rounded-xl bg-gold-soft p-3"><p className="mb-2 text-sm font-semibold text-[#6f5119]">Parecem se repetir todo mês:</p>{sug.data.map((s) => <div key={s.name} className="flex items-center justify-between py-1 text-sm"><span>{s.name} · {money(s.amount)}</span><button className="font-semibold text-brand underline" onClick={() => make.mutate(s)}>Tornar recorrente</button></div>)}</div>}
    </div>
  );
}

// ---------------- Divisão de contas ----------------
export function SettlementPage() {
  const { me } = useAuth();
  const [ym, setYm] = useMonth();
  const q = useQuery({ queryKey: ["settlement", ym], queryFn: () => api.get<{ members: { user_id: string; name: string; paid: string; should_pay: string; balance: string }[]; transfer: { from: string; to: string; amount: string } | null; note: string }>("/settlements", { month: ym }) });
  const mode = me?.couple?.split_mode;
  const setMode = useAction((m: string) => api.patch("/couple", { split_mode: m }), { success: "Regra de divisão atualizada." });
  const ref = useForm<{ v: string }>({ defaultValues: { v: me?.my_income_reference ?? "0" } });
  const saveRef = useAction((v: string) => api.put("/couple/me/income-reference", { income_reference: toDecimal(v) }), { success: "Renda de referência atualizada." });
  const { refresh } = useAuth();
  return (
    <div>
      <PageHeader title="Divisão de contas" subtitle="Quanto cada um deveria contribuir, quanto pagou e a diferença. Só entram despesas compartilhadas já pagas." action={<MonthPicker value={ym} onChange={setYm} />} />
      <div className="card mb-5">
        <h2 className="mb-3 font-bold">Regra geral do casal</h2>
        <Segmented value={(mode ?? "equal") as "equal" | "proportional"} onChange={(m) => setMode.mutate(m)} options={[{ value: "equal", label: "50/50" }, { value: "proportional", label: "Proporcional à renda" }]} />
        <p className="mt-2 text-xs text-ink-soft">Cada despesa pode usar outra divisão sem mudar esta regra.</p>
        <form className="mt-4 flex max-w-sm items-end gap-2" onSubmit={ref.handleSubmit(async (v) => { await saveRef.mutateAsync(v.v); await refresh(); })}>
          <Field label="Minha renda de referência (R$)">{(id) => <input id={id} inputMode="decimal" className="input" {...ref.register("v")} />}</Field>
          <button className="btn-soft shrink-0">Salvar</button>
        </form>
      </div>
      <Async q={q}>{(s) => (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {s.members.map((m) => (
              <div key={m.user_id} className="card"><p className="font-bold">{m.name}</p>
                <dl className="mt-3 space-y-1.5 text-sm"><div className="flex justify-between"><dt className="text-ink-soft">Deveria contribuir</dt><dd className="amount font-semibold">{money(m.should_pay)}</dd></div><div className="flex justify-between"><dt className="text-ink-soft">Pagou</dt><dd className="amount font-semibold">{money(m.paid)}</dd></div><div className="flex justify-between border-t border-ink/5 pt-1.5"><dt className="text-ink-soft">Diferença</dt><dd className={`amount font-bold ${Number(m.balance) < 0 ? "text-danger" : "text-brand-600"}`}>{money(m.balance)}</dd></div></dl></div>
            ))}
          </div>
          <div className="card mt-4 text-center">{s.transfer ? <p className="text-lg"><span className="font-bold">{s.transfer.from}</span> deve <span className="amount font-bold text-brand">{money(s.transfer.amount)}</span> a <span className="font-bold">{s.transfer.to}</span></p> : <p className="text-ink-soft">Vocês estão quites neste mês.</p>}</div>
          <div className="mt-4"><Disclaimer>{s.note}</Disclaimer></div>
        </>
      )}</Async>
    </div>
  );
}

// ---------------- Movimentações ----------------
export function MovementsPage() {
  const [ym, setYm] = useMonth();
  const inc = useQuery({ queryKey: ["incomes", ym, "all"], queryFn: () => api.get<Income[]>("/incomes", { month: ym, scope: "all" }) });
  const exp = useQuery({ queryKey: ["expenses", ym, "all"], queryFn: () => api.get<Expense[]>("/expenses", { month: ym, scope: "all" }) });
  return (
    <div>
      <PageHeader title="Movimentações" subtitle="Receitas e despesas do mês em ordem de data." action={<MonthPicker value={ym} onChange={setYm} />} />
      <Async q={inc}>{(incomes) => <Async q={exp}>{(expenses) => {
        const rows = [...incomes.map((i) => ({ k: "i" + i.id, date: i.received_date ?? i.expected_date, title: i.description, amount: Number(i.amount), income: true, status: i.status === "received" ? "Recebida" : "Prevista", vis: i.visibility, who: i.mine ? "Eu" : "Parceiro(a)" })),
          ...expenses.map((e) => ({ k: "e" + e.id, date: e.paid_date ?? e.due_date, title: e.name, amount: -Number(e.amount), income: false, status: e.status === "paid" ? "Paga" : "Pendente", vis: e.visibility, who: e.owner_name.split(" ")[0] }))].sort((a, b) => a.date.localeCompare(b.date));
        if (!rows.length) return <Empty icon={<Receipt className="h-5 w-5" />} title="Sem movimentações neste mês" text="Cadastrem receitas e despesas para vê-las aqui." />;
        return <ul className="card divide-y divide-ink/5 !p-2">{rows.map((r) => <li key={r.k} className="flex items-center gap-3 px-3 py-3"><span className="w-12 text-xs text-ink-soft">{dateBR(r.date).slice(0, 5)}</span><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{r.title}</p><p className="text-xs text-ink-soft">{r.status} · {r.who} · {r.vis === "shared" ? "compartilhada" : "individual"}</p></div><span className={`amount text-sm font-bold ${r.income ? "text-brand-600" : "text-ink"}`}>{r.income ? "+" : "−"} {money(Math.abs(r.amount))}</span></li>)}</ul>;
      }}</Async>}</Async>
    </div>
  );
}
