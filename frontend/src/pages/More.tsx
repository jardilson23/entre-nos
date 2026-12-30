import { useQuery } from "@tanstack/react-query";
import { Bell, BookOpen, Check, Copy, Link2, MessageCircle } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Async, Badge, Disclaimer, Empty, Field, Modal, MonthPicker, PageHeader, Segmented, Progress, useToast } from "../components/ui";
import { useAuth } from "../contexts/AuthContext";
import { useAction, useMonth } from "../hooks/useAction";
import { api } from "../services/api";
import { CalEvent, Lesson, Notification } from "../types";
import { currentMonth, dateBR, money, num, toDecimal, todayISO, validMoney } from "../utils/format";

// ---------------- Calendário ----------------
const TYPE = { income: { c: "bg-brand-600", l: "Receita" }, expense: { c: "bg-danger", l: "Despesa" }, debt: { c: "bg-gold", l: "Parcela" }, goal: { c: "bg-ink", l: "Meta" } } as const;

export function CalendarPage() {
  const [ym, setYm] = useMonth();
  const [view, setView] = useState<"month" | "week">("month");
  const [sel, setSel] = useState(todayISO());
  const q = useQuery({ queryKey: ["calendar", ym], queryFn: () => api.get<CalEvent[]>("/calendar", { month: ym }) });
  const [y, m] = ym.split("-").map(Number);
  const first = new Date(y, m - 1, 1);
  const days = new Date(y, m, 0).getDate();
  const cells: (string | null)[] = [...Array(first.getDay()).fill(null), ...Array.from({ length: days }, (_, i) => `${ym}-${String(i + 1).padStart(2, "0")}`)];
  while (cells.length % 7) cells.push(null);
  const selDate = new Date(sel + "T12:00:00");
  const weekStart = new Date(selDate); weekStart.setDate(selDate.getDate() - selDate.getDay());
  const week = Array.from({ length: 7 }, (_, i) => { const d = new Date(weekStart); d.setDate(weekStart.getDate() + i); return d.toISOString().slice(0, 10); });
  return (
    <div>
      <PageHeader title="Calendário financeiro" subtitle="Recebimentos, contas, parcelas e prazos de metas." action={<MonthPicker value={ym} onChange={(v) => { setYm(v); setSel(`${v}-01`); }} />} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><Segmented value={view} onChange={setView} options={[{ value: "month", label: "Mês" }, { value: "week", label: "Semana" }]} />
        <div className="flex flex-wrap gap-3 text-xs">{Object.values(TYPE).map((t) => <span key={t.l} className="flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-full ${t.c}`} />{t.l}</span>)}</div></div>
      <Async q={q}>{(events) => {
        const by = (d: string) => events.filter((e) => e.date === d);
        const list = (d: string) => by(d).map((e, i) => <li key={i} className="flex items-center gap-2 text-sm"><span className={`h-2 w-2 shrink-0 rounded-full ${TYPE[e.type].c}`} /><span className="min-w-0 flex-1 truncate">{e.title}</span><span className="amount font-semibold">{money(e.amount)}</span></li>);
        return (
          <>
            {view === "month" ? (
              <div className="card !p-3"><div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-ink-soft">{["D", "S", "T", "Q", "Q", "S", "S"].map((d, i) => <div key={i} className="py-1">{d}</div>)}</div>
                <div className="grid grid-cols-7 gap-1">{cells.map((d, i) => d ? (
                  <button key={i} onClick={() => setSel(d)} aria-label={`Dia ${Number(d.slice(8))}`} className={`flex min-h-14 flex-col items-center rounded-xl p-1.5 text-sm transition-colors sm:min-h-20 ${d === sel ? "bg-brand text-white" : d === todayISO() ? "bg-gold-soft" : "hover:bg-ink/5"}`}>
                    <span className="font-semibold">{Number(d.slice(8))}</span><span className="mt-1 flex flex-wrap justify-center gap-0.5">{by(d).slice(0, 4).map((e, k) => <span key={k} className={`h-1.5 w-1.5 rounded-full ${TYPE[e.type].c} ${d === sel ? "ring-1 ring-white" : ""}`} />)}</span></button>) : <div key={i} />)}</div></div>
            ) : (
              <div className="card !p-3"><div className="grid gap-2 sm:grid-cols-7">{week.map((d) => <div key={d} className={`rounded-xl p-2 ${d === todayISO() ? "bg-gold-soft" : "bg-paper"}`}><p className="mb-1 text-xs font-semibold text-ink-soft">{dateBR(d).slice(0, 5)}</p><ul className="space-y-1">{list(d)}</ul></div>)}</div></div>
            )}
            {view === "month" && <div className="card mt-4"><h2 className="mb-2 font-bold">{dateBR(sel)}</h2>{by(sel).length ? <ul className="space-y-2">{list(sel)}</ul> : <p className="text-sm text-ink-soft">Nada marcado neste dia.</p>}</div>}
          </>);
      }}</Async>
    </div>
  );
}

// ---------------- Notificações ----------------
const PREFS = [["salary", "Salários e recebimentos"], ["bills", "Contas e vencimentos"], ["goals", "Metas"], ["budget", "Orçamento e planejamento"], ["partner", "Ações do parceiro(a) e convites"]];

export function NotificationsPage() {
  const { me, refresh } = useAuth();
  const q = useQuery({ queryKey: ["notifications", "list"], queryFn: () => api.get<{ unread: number; items: Notification[] }>("/notifications") });
  const read = useAction((id: string) => api.post(`/notifications/${id}/read`));
  const all = useAction(() => api.post("/notifications/read-all"), { success: "Tudo marcado como lido." });
  const pref = useAction((p: Record<string, boolean>) => api.put("/auth/me/notification-preferences", { prefs: p }), { success: "Preferência salva.", onSuccess: () => refresh() });
  return (
    <div>
      <PageHeader title="Notificações" subtitle="Avisos dentro do aplicativo. Não enviamos SMS, e-mail, WhatsApp nem push nesta versão." action={<button className="btn-soft" onClick={() => all.mutate(undefined as never)}><Check className="h-4 w-4" /> Marcar tudo como lido</button>} />
      <Async q={q}>{(d) => d.items.length === 0 ? <Empty icon={<Bell className="h-5 w-5" />} title="Tudo tranquilo" text="Quando houver salário previsto, conta perto de vencer ou novidade do parceiro, aparece aqui." /> : (
        <ul className="space-y-2.5">{d.items.map((n) => (
          <li key={n.id} className={`card flex items-start gap-3 !p-4 ${n.read ? "opacity-70" : "border-l-4 border-gold"}`}>
            <div className="min-w-0 flex-1"><p className="font-semibold">{n.title}</p><p className="text-sm text-ink-soft">{n.body}</p>{n.link && <Link to={n.link} className="mt-1 inline-block text-sm font-semibold text-brand-600 hover:underline">Abrir</Link>}</div>
            {!n.read && <button className="btn-ghost !py-1.5 text-xs" onClick={() => read.mutate(n.id)}>Marcar como lida</button>}
          </li>))}</ul>)}</Async>
      <div className="card mt-6"><h2 className="mb-3 font-bold">Preferências</h2>{PREFS.map(([k, l]) => { const on = me?.notification_prefs?.[k] !== false; return <label key={k} className="flex cursor-pointer items-center justify-between border-t border-ink/5 py-2.5 text-sm first:border-0">{l}<input type="checkbox" role="switch" aria-label={l} checked={on} onChange={() => pref.mutate({ [k]: !on })} className="h-5 w-5 accent-[#174D40]" /></label>; })}</div>
    </div>
  );
}

// ---------------- Aprender juntos ----------------
export function LearnPage() {
  const q = useQuery({ queryKey: ["education"], queryFn: () => api.get<{ completed: number; total: number; items: Lesson[] }>("/education") });
  const [open, setOpen] = useState<Lesson | null>(null);
  const done = useAction((p: { id: string; challenge?: boolean }) => api.post<Lesson>(`/education/${p.id}/complete`, {}, p.challenge ? { challenge: "true" } : undefined), { onSuccess: (l) => setOpen(l) });
  return (
    <div>
      <PageHeader title="Aprender juntos" subtitle="Pequenas aulas e desafios para decidirem o dinheiro em conjunto. Conteúdo educativo geral, não é recomendação profissional personalizada." />
      <Async q={q}>{(d) => (
        <>
          <div className="card mb-4"><div className="mb-2 flex justify-between text-sm"><span className="font-semibold">Seu progresso</span><span>{d.completed} de {d.total} aulas</span></div><Progress value={(d.completed / Math.max(1, d.total)) * 100} /></div>
          <div className="grid gap-3 md:grid-cols-2">{d.items.map((l) => (
            <button key={l.id} onClick={() => setOpen(l)} className="card text-left transition-shadow hover:shadow-md"><div className="flex items-start gap-3"><span className="rounded-xl bg-brand-50 p-2.5 text-brand"><BookOpen className="h-5 w-5" /></span><div><p className="font-semibold">{l.title}</p><p className="mt-0.5 text-sm text-ink-soft">{l.description}</p><p className="mt-2 flex items-center gap-2 text-xs text-ink-soft">{l.minutes} min {l.completed && <Badge tone="ok">Concluída</Badge>}{l.challenge_done && <Badge tone="gold">Desafio feito</Badge>}</p></div></div></button>))}</div>
        </>)}</Async>
      <Modal open={!!open} onClose={() => setOpen(null)} title={open?.title ?? ""}>
        {open && <div className="space-y-4"><p className="whitespace-pre-line text-[15px] leading-relaxed">{open.body}</p>
          {open.challenge && <div className="rounded-xl bg-gold-soft p-3 text-sm text-[#6f5119]"><p>{open.challenge}</p><button className="mt-2 font-semibold underline" disabled={open.challenge_done} onClick={() => done.mutate({ id: open.id, challenge: true })}>{open.challenge_done ? "Desafio concluído" : "Marcar desafio como feito"}</button></div>}
          <button className="btn-primary w-full" disabled={open.completed || done.isPending} onClick={() => done.mutate({ id: open.id })}>{open.completed ? "Aula concluída" : "Concluir aula"}</button></div>}
      </Modal>
    </div>
  );
}

// ---------------- Revisão mensal ----------------
type Closing = { month: string; received: string; spent: string; contributed_to_goals: string; saved_vs_budget: string | null; pending_expenses: { id: string; name: string; amount: string }[]; previous: { month: string; received: string; spent: string }; spent_change: string; note: string };
export function ReviewPage() {
  const [ym, setYm] = useMonth(currentMonth());
  const [form, setForm] = useState({ goals_next_month: "", attention_points: "", notes: "" });
  const c = useQuery({ queryKey: ["closing", ym], queryFn: () => api.get<Closing>("/reviews/closing", { month: ym }) });
  const list = useQuery({ queryKey: ["reviews"], queryFn: () => api.get<{ id: string; month: string; goals_next_month: string | null; attention_points: string | null; notes: string | null; author: string; created_at: string }[]>("/reviews") });
  const save = useAction(() => api.post("/reviews", { month: ym, ...form }), { success: "Revisão salva no histórico.", onSuccess: () => setForm({ goals_next_month: "", attention_points: "", notes: "" }) });
  return (
    <div>
      <PageHeader title="Revisão mensal" subtitle="Uma conversa de 30 minutos: vejam o mês, anotem os combinados e sigam em frente." action={<MonthPicker value={ym} onChange={setYm} />} />
      <Async q={c}>{(d) => (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="card !p-4"><p className="text-xs text-ink-soft">Recebido (compartilhado)</p><p className="amount text-xl font-bold">{money(d.received)}</p></div>
            <div className="card !p-4"><p className="text-xs text-ink-soft">Gasto</p><p className="amount text-xl font-bold">{money(d.spent)}</p><p className="text-xs text-ink-soft">{num(d.spent_change) >= 0 ? "+" : "−"}{money(Math.abs(num(d.spent_change)))} vs. {d.previous.month}</p></div>
            <div className="card !p-4"><p className="text-xs text-ink-soft">Contribuições às metas</p><p className="amount text-xl font-bold">{money(d.contributed_to_goals)}</p></div>
            <div className="card !p-4"><p className="text-xs text-ink-soft">Economia vs. orçamento da casa</p><p className="amount text-xl font-bold">{d.saved_vs_budget == null ? "—" : money(d.saved_vs_budget)}</p></div>
          </div>
          <div className="card mt-4"><h2 className="mb-2 font-bold">Contas pendentes</h2>{d.pending_expenses.length ? d.pending_expenses.map((e) => <p key={e.id} className="flex justify-between border-t border-ink/5 py-1.5 text-sm first:border-0"><span>{e.name}</span><span className="amount font-semibold">{money(e.amount)}</span></p>) : <p className="text-sm text-ink-soft">Nenhuma conta pendente. 🎉</p>}</div>
        </>)}</Async>
      <form className="card mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined as never); }}>
        <h2 className="font-bold">Nossa conversa</h2>
        <Field label="Objetivos para o próximo mês">{(id) => <textarea id={id} rows={2} className="input" value={form.goals_next_month} onChange={(e) => setForm({ ...form, goals_next_month: e.target.value })} />}</Field>
        <Field label="Pontos de atenção">{(id) => <textarea id={id} rows={2} className="input" value={form.attention_points} onChange={(e) => setForm({ ...form, attention_points: e.target.value })} />}</Field>
        <Field label="Anotações">{(id) => <textarea id={id} rows={3} className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />}</Field>
        <button className="btn-primary" disabled={save.isPending}>Salvar revisão de {ym}</button>
      </form>
      <Async q={list}>{(rows) => rows.length > 0 && <div className="mt-6 space-y-3"><h2 className="font-bold">Histórico de revisões</h2>{rows.map((r) => <div key={r.id} className="card !p-4 text-sm"><p className="font-semibold">{r.month} <span className="font-normal text-ink-soft">· {r.author}</span></p>{r.goals_next_month && <p className="mt-1"><b>Objetivos:</b> {r.goals_next_month}</p>}{r.attention_points && <p><b>Atenção:</b> {r.attention_points}</p>}{r.notes && <p><b>Notas:</b> {r.notes}</p>}</div>)}</div>}</Async>
    </div>
  );
}

// ---------------- Simulador ----------------
type Sim = { monthly_cost: string; installments: number; free_money_before: string; free_money_after: string; committed_after: string; commitment_ratio: number | null; verdict: "ok" | "atencao" | "nao_cabe"; months_of_goal_delay: number | null; message: string; monthly_income_used: string; used_reference_income: boolean; disclaimer: string };
export function SimulatorPage() {
  const [price, setPrice] = useState("");
  const [pay, setPay] = useState<"cash" | "installments">("cash");
  const [n, setN] = useState("10");
  const [shared, setShared] = useState<"shared" | "mine">("shared");
  const sim = useAction(() => api.post<Sim>("/simulator/purchase", { price: toDecimal(price), payment: pay, installments: Number(n) || 1, shared: shared === "shared" }));
  const r = sim.data;
  return (
    <div>
      <PageHeader title="Simulador de compras" subtitle="Vejam o impacto no orçamento do mês e nas metas antes de decidir." />
      <div className="grid gap-4 lg:grid-cols-2">
        <form className="card space-y-4" onSubmit={(e) => { e.preventDefault(); sim.mutate(undefined as never); }}>
          <Field label="Valor da compra (R$)">{(id) => <input id={id} inputMode="decimal" className="input" value={price} onChange={(e) => setPrice(e.target.value)} />}</Field>
          <Segmented value={pay} onChange={setPay} options={[{ value: "cash", label: "À vista" }, { value: "installments", label: "Parcelado" }]} />
          {pay === "installments" && <Field label="Número de parcelas">{(id) => <input id={id} inputMode="numeric" className="input" value={n} onChange={(e) => setN(e.target.value)} />}</Field>}
          <Segmented value={shared} onChange={setShared} options={[{ value: "shared", label: "Compra do casal" }, { value: "mine", label: "Só minha" }]} />
          <button className="btn-primary w-full" disabled={!validMoney(price) || sim.isPending}>Simular</button>
        </form>
        <div className="card">{!r ? <Empty title="Resultado da simulação" text="Preencham o valor e simulem para ver o impacto." /> : (
          <div className="space-y-3" role="status"><Badge tone={r.verdict === "ok" ? "ok" : r.verdict === "atencao" ? "warn" : "danger"}>{r.verdict === "ok" ? "Cabe" : r.verdict === "atencao" ? "Atenção" : "Não cabe"}</Badge>
            <p className="font-semibold">{r.message}</p>
            <dl className="space-y-1.5 text-sm"><div className="flex justify-between"><dt className="text-ink-soft">Custo mensal</dt><dd className="amount font-semibold">{money(r.monthly_cost)} × {r.installments}</dd></div><div className="flex justify-between"><dt className="text-ink-soft">Dinheiro livre antes</dt><dd className="amount font-semibold">{money(r.free_money_before)}</dd></div><div className="flex justify-between"><dt className="text-ink-soft">Dinheiro livre depois</dt><dd className="amount font-semibold">{money(r.free_money_after)}</dd></div>{r.months_of_goal_delay != null && <div className="flex justify-between"><dt className="text-ink-soft">Equivale a</dt><dd className="font-semibold">{r.months_of_goal_delay} mês(es) de contribuição às metas</dd></div>}</dl>
            {r.used_reference_income && <p className="text-xs text-ink-soft">Sem receitas lançadas no mês: usamos a renda de referência.</p>}<Disclaimer>{r.disclaimer}</Disclaimer></div>)}</div>
      </div>
    </div>
  );
}

// ---------------- Relatórios ----------------
export function ReportsPage() {
  const first = `${currentMonth()}-01`;
  const [start, setStart] = useState(first);
  const [end, setEnd] = useState(todayISO());
  const [by, setBy] = useState<"category" | "person" | "visibility" | "goal">("category");
  const q = useQuery({ queryKey: ["report", start, end, by], queryFn: () => api.get<{ rows: { label: string; total: string; count: number; paid?: string; pending?: string }[]; total: string; income_received: string }>("/reports", { start, end, group_by: by }), enabled: end >= start });
  return (
    <div>
      <PageHeader title="Relatórios" subtitle="Só entram os lançamentos que vocês têm permissão de ver." />
      <div className="card mb-4 flex flex-wrap items-end gap-3"><Field label="De">{(id) => <input id={id} type="date" className="input" value={start} onChange={(e) => setStart(e.target.value)} />}</Field><Field label="Até">{(id) => <input id={id} type="date" className="input" value={end} onChange={(e) => setEnd(e.target.value)} />}</Field><Field label="Agrupar por">{(id) => <select id={id} className="input" value={by} onChange={(e) => setBy(e.target.value as typeof by)}><option value="category">Categoria</option><option value="person">Pessoa</option><option value="visibility">Individual × compartilhada</option><option value="goal">Objetivo</option></select>}</Field></div>
      {end < start ? <p role="alert" className="text-sm text-danger">A data final deve ser posterior à inicial.</p> : (
        <Async q={q}>{(d) => d.rows.length === 0 ? <Empty title="Sem dados no período" text="Ajuste as datas ou cadastre lançamentos." /> : (
          <div className="card"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-ink-soft"><th className="pb-2 font-medium">{by === "goal" ? "Objetivo" : "Grupo"}</th><th className="pb-2 text-right font-medium">Itens</th><th className="pb-2 text-right font-medium">Total</th></tr></thead><tbody>{d.rows.map((r) => <tr key={r.label} className="border-t border-ink/5"><td className="py-2">{r.label}</td><td className="py-2 text-right">{r.count}</td><td className="amount py-2 text-right font-semibold">{money(r.total)}</td></tr>)}</tbody><tfoot><tr className="border-t border-ink/10 font-bold"><td className="pt-2">Total</td><td /><td className="amount pt-2 text-right">{money(d.total)}</td></tr></tfoot></table>{by !== "goal" && <p className="mt-3 text-xs text-ink-soft">Receitas recebidas no período (visíveis a você): {money(d.income_received)}</p>}</div>)}</Async>)}
    </div>
  );
}

// ---------------- Assistente ----------------
export function AssistantPage() {
  const [text, setText] = useState("");
  const [log, setLog] = useState<{ q: string; a: string }[]>([]);
  const ask = useAction((question: string) => api.post<{ answer: string }>("/assistant/ask", { question }), { onSuccess: (r) => { setLog((l) => [...l, { q: text, a: r.answer }]); setText(""); } });
  const examples = ["Podemos comprar uma televisão de R$ 2.000?", "Quanto precisamos guardar por mês?", "Estamos gastando mais do que recebemos?", "Qual dívida deveríamos priorizar?", "Podemos viajar em julho?"];
  return (
    <div>
      <PageHeader title="Assistente financeiro" subtitle="Análises calculadas com as regras do app sobre os dados que vocês podem ver. Ainda não há inteligência artificial conectada." />
      <div className="mb-4 flex flex-wrap gap-2">{examples.map((e) => <button key={e} className="btn-ghost border border-ink/10 !py-1.5 text-xs" onClick={() => setText(e)}>{e}</button>)}</div>
      <div className="space-y-3">{log.map((m, i) => <div key={i} className="space-y-2"><p className="ml-auto w-fit max-w-[85%] rounded-2xl bg-brand px-4 py-2.5 text-sm text-white">{m.q}</p><p className="max-w-[90%] rounded-2xl bg-white px-4 py-2.5 text-sm shadow-soft"><MessageCircle className="mr-1.5 inline h-4 w-4 text-brand-600" />{m.a}</p></div>)}</div>
      <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim().length >= 3) ask.mutate(text.trim()); }}><input aria-label="Pergunta" className="input" placeholder="Pergunte sobre o orçamento de vocês" value={text} onChange={(e) => setText(e.target.value)} /><button className="btn-primary shrink-0" disabled={ask.isPending}>Perguntar</button></form>
      <div className="mt-4"><Disclaimer>Respostas determinísticas, sem IA externa. Não são aconselhamento financeiro profissional.</Disclaimer></div>
    </div>
  );
}

// ---------------- Configurações ----------------
export function SettingsPage() {
  const { me, signOut, refresh } = useAuth();
  const toast = useToast();
  const [link, setLink] = useState("");
  const [name, setName] = useState(me?.couple?.name ?? "");
  const invite = useAction(() => api.post<{ link: string }>("/couple/invitations"), { onSuccess: (r) => setLink(r.link) });
  const rename = useAction(() => api.patch("/couple", { name }), { success: "Nome atualizado.", onSuccess: () => refresh() });
  const audit = useQuery({ queryKey: ["audit"], queryFn: () => api.get<{ id: string; entity: string; action: string; detail: Record<string, string>; user: string; created_at: string }[]>("/audit") });
  const two = (me?.couple?.members.length ?? 0) >= 2;
  return (
    <div className="space-y-5">
      <PageHeader title="Configurações" />
      <div className="card"><h2 className="font-bold">Conta</h2><p className="mt-2 text-sm">{me?.name}</p><p className="text-sm text-ink-soft">{me?.email}</p><button className="btn-ghost mt-3" onClick={signOut}>Sair da conta</button></div>
      <div className="card space-y-3"><h2 className="font-bold">Nosso espaço</h2>
        <form className="flex max-w-md items-end gap-2" onSubmit={(e) => { e.preventDefault(); rename.mutate(undefined as never); }}><Field label="Nome do espaço">{(id) => <input id={id} className="input" value={name} onChange={(e) => setName(e.target.value)} />}</Field><button className="btn-soft shrink-0">Salvar</button></form>
        <p className="text-sm text-ink-soft">Integrantes: {me?.couple?.members.map((m) => m.name).join(" e ")}</p>
        {!two && <div className="space-y-2"><button className="btn-soft" onClick={() => invite.mutate(undefined as never)}><Link2 className="h-4 w-4" /> Gerar link de convite</button>{link && <div className="flex items-center gap-2 rounded-xl bg-brand-50 p-3"><input readOnly aria-label="Link de convite" value={link} className="min-w-0 flex-1 bg-transparent text-sm outline-none" /><button className="btn-ghost !p-2" aria-label="Copiar link" onClick={async () => { await navigator.clipboard?.writeText(link); toast("Link copiado."); }}><Copy className="h-4 w-4" /></button></div>}<p className="text-xs text-ink-soft">Válido por 72 horas e de uso único. Um novo link cancela o anterior.</p></div>}</div>
      <div className="card"><h2 className="font-bold">Privacidade</h2><p className="mt-2 text-sm text-ink-soft">Seus lançamentos individuais só aparecem para você, e o servidor garante isso em cada consulta. O que é compartilhado aparece para os dois, com o nome de quem registrou. Dados tratados conforme princípios da LGPD.</p></div>
      <div className="card"><h2 className="mb-2 font-bold">Histórico de alterações</h2><Async q={audit}>{(rows) => rows.length === 0 ? <p className="text-sm text-ink-soft">Nenhuma alteração registrada ainda.</p> : <ul className="divide-y divide-ink/5 text-sm">{rows.slice(0, 20).map((a) => <li key={a.id} className="py-2"><b>{a.user}</b> · {a.entity} · {a.action} <span className="text-xs text-ink-soft">{new Date(a.created_at).toLocaleString("pt-BR")}</span></li>)}</ul>}</Async></div>
    </div>
  );
}
