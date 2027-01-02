import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CreditCard, Home as HomeIcon, Palmtree, PiggyBank, ShieldCheck, Sparkles, UserRound } from "lucide-react";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Link } from "react-router-dom";
import { Async, Badge, Disclaimer, Empty, MonthPicker, Progress, Segmented } from "../components/ui";
import { useAuth } from "../contexts/AuthContext";
import { useAction, useMonth } from "../hooks/useAction";
import { api } from "../services/api";
import { Dashboard } from "../types";
import { dateBR, joinNames, money, num, shortMonth, todayISO } from "../utils/format";

const PALETTE = ["#174D40", "#27856B", "#D3A45E", "#7fb5a3", "#C4504A", "#9aa8a2", "#e3c48f"];
const tip = { formatter: (v: number) => money(v), contentStyle: { borderRadius: 12, border: "none", boxShadow: "0 8px 24px -12px rgba(23,44,38,.3)" } };

function Metric({ label, value, tone }: { label: string; value: string; tone?: "danger" | "ok" }) {
  return (
    <div className="card !p-4">
      <p className="text-xs font-medium text-ink-soft">{label}</p>
      <p className={`amount mt-1 text-xl font-bold ${tone === "danger" ? "text-danger" : tone === "ok" ? "text-brand-600" : "text-ink"}`}>{money(value)}</p>
    </div>
  );
}

function SplitCircles({ members }: { members: Dashboard["division"]["members"] }) {
  const total = members.reduce((s, m) => s + num(m.share), 0);
  const size = (m: Dashboard["division"]["members"][number]) => 84 + (total > 0 ? (num(m.share) / total) * 84 : 42);
  if (members.length < 2) return null;
  return (
    <figure className="flex flex-col items-center gap-3" aria-label="Divisão das despesas compartilhadas do mês">
      <div className="flex items-center" aria-hidden>
        {members.map((m, i) => (
          <span key={m.user_id} className={`grid place-items-center rounded-full text-2xl font-bold ring-1 ring-white/30 backdrop-blur-sm ${i === 0 ? "bg-brand-600/90 text-white" : "-ml-10 bg-gold/90 text-ink"}`} style={{ width: size(m), height: size(m) }}>{m.name[0]}</span>
        ))}
      </div>
      <figcaption className="text-center text-xs text-white/70">{members.map((m) => `${m.name.split(" ")[0]} ${money(m.share)}`).join("  ·  ")}</figcaption>
    </figure>
  );
}

export default function DashboardPage() {
  const { me } = useAuth();
  const [ym, setYm] = useMonth();
  const [scope, setScope] = useState<"couple" | "mine">("couple");
  const q = useQuery({ queryKey: ["dashboard", ym, scope], queryFn: () => api.get<Dashboard>("/dashboard", { month: ym, scope }) });
  const pay = useAction((id: string) => api.post(`/expenses/${id}/pay`, { paid_date: todayISO() }), { success: "Pagamento registrado." });
  const names = joinNames(me?.couple?.members.map((m) => m.name.split(" ")[0]) ?? []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented value={scope} onChange={setScope} options={[{ value: "couple", label: "Casal" }, { value: "mine", label: "Só meus" }]} />
        <MonthPicker value={ym} onChange={setYm} />
      </div>
      <Async q={q}>
        {(d) => {
          const empty = num(d.summary.received) + num(d.summary.expected) + num(d.summary.paid) + num(d.summary.pending) + num(d.summary.debt_open_total) === 0 && !d.cards.emergency && !d.cards.travel;
          const chart = d.charts.income_vs_expenses.map((r) => ({ name: shortMonth(r.month), Receitas: num(r.income), Despesas: num(r.expenses) }));
          const cats = d.charts.expenses_by_category.map((c) => ({ name: c.name, value: num(c.total) }));
          const evo = d.charts.goals_evolution.map((r) => ({ name: shortMonth(r.month), Contribuições: num(r.contributions) }));
          const cmp = [{ name: "Mês anterior", v: num(d.charts.month_comparison.previous) }, { name: "Este mês", v: num(d.charts.month_comparison.current) }];
          const part = d.charts.participation.map((p) => ({ name: p.name, value: num(p.share) })).filter((p) => p.value > 0);
          const deficit = num(d.summary.budget_balance_estimate) < 0;
          return (
            <>
              <section className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#1f6d58] via-brand to-[#0e3128] p-6 text-white shadow-soft sm:p-9">
                <span aria-hidden className="absolute -right-16 -top-20 h-72 w-72 rounded-full bg-white/[.05]" />
                <span aria-hidden className="absolute -bottom-28 right-28 h-64 w-64 rounded-full bg-gold/[.12]" />
                <div className="relative flex flex-wrap items-center justify-between gap-6">
                  <div className="max-w-md">
                    <h1 className="text-2xl font-extrabold leading-tight tracking-tight sm:text-[34px]">Olá, {names}! Vamos cuidar dos planos de vocês?</h1>
                    <p className="mt-2 text-sm text-white/70">{scope === "couple" ? "Resumo do que é compartilhado entre vocês." : "Resumo dos seus lançamentos individuais."}</p>
                  </div>
                  {scope === "couple" && <SplitCircles members={d.division.members} />}
                </div>
              </section>

              {empty && (
                <Empty icon={<Sparkles className="h-5 w-5" />} title="Tudo em branco por aqui" text="Comecem cadastrando um salário e a primeira despesa da casa. O painel se completa sozinho."
                  action={<div className="flex flex-wrap justify-center gap-2"><Link to="/receitas" className="btn-primary">Cadastrar salário</Link><Link to="/despesas" className="btn-soft">Nova despesa</Link></div>} />
              )}

              <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Resumo financeiro">
                <div className="col-span-2 rounded-[20px] bg-brand-50 p-5 ring-1 ring-brand/10 lg:row-span-1">
                  <p className="text-xs font-medium text-ink-soft">Saldo orçamentário estimado</p>
                  <p className={`amount mt-1 text-2xl font-bold ${deficit ? "text-danger" : "text-brand"}`}>{money(d.summary.budget_balance_estimate)}</p>
                  <p className="mt-1 text-xs text-ink-soft">Estimativa a partir dos lançamentos. Não é saldo bancário.</p>
                </div>
                <Metric label="Receitas recebidas" value={d.summary.received} tone="ok" />
                <Metric label="Receitas previstas" value={d.summary.expected} />
                <Metric label="Despesas realizadas" value={d.summary.paid} />
                <Metric label="Despesas pendentes" value={d.summary.pending} />
                <Metric label="Separado para objetivos" value={d.summary.reserved_for_goals} />
                <Metric label="Dívidas em aberto" value={d.summary.debt_open_total} />
              </section>

              <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Cartões">
                <Link to="/despesas" className="card"><div className="flex items-center gap-2 text-sm font-semibold text-brand"><HomeIcon className="h-4 w-4" /> Nossa casa</div><p className="amount mt-3 text-xl font-bold">{money(num(d.cards.house.paid) + num(d.cards.house.pending))}</p><p className="text-xs text-ink-soft">{money(d.cards.house.paid)} pagos · {money(d.cards.house.pending)} pendentes</p></Link>
                <Link to="/despesas" className="card"><div className="flex items-center gap-2 text-sm font-semibold text-brand"><UserRound className="h-4 w-4" /> Despesas pessoais</div><p className="amount mt-3 text-xl font-bold">{money(num(d.cards.personal.paid) + num(d.cards.personal.pending))}</p><p className="text-xs text-ink-soft">Só você vê. {money(d.cards.personal.pending)} pendentes</p></Link>
                <Link to="/dividas" className="card"><div className="flex items-center gap-2 text-sm font-semibold text-brand"><CreditCard className="h-4 w-4" /> Dívidas</div><p className="amount mt-3 text-xl font-bold">{money(d.cards.debts.open_total)}</p><p className="text-xs text-ink-soft">{d.cards.debts.count} em aberto · {money(d.cards.debts.monthly)}/mês</p></Link>
                <Link to="/metas" className="card"><div className="flex items-center gap-2 text-sm font-semibold text-brand"><ShieldCheck className="h-4 w-4" /> Reserva de emergência</div>{d.cards.emergency ? (<><p className="amount mt-3 text-xl font-bold">{money(d.cards.emergency.accumulated)}</p><div className="my-2"><Progress value={d.cards.emergency.percent} /></div><p className="text-xs text-ink-soft">{d.cards.emergency.percent}% de {money(d.cards.emergency.target)} · reservado no planejamento</p></>) : <p className="mt-3 text-sm text-ink-soft">Ainda sem meta. Crie em Metas.</p>}</Link>
                <Link to="/metas" className="card"><div className="flex items-center gap-2 text-sm font-semibold text-brand"><Palmtree className="h-4 w-4" /> Viagem</div>{d.cards.travel ? (<><p className="amount mt-3 text-xl font-bold">{money(d.cards.travel.accumulated)}</p><div className="my-2"><Progress value={d.cards.travel.percent} tone="gold" /></div><p className="text-xs text-ink-soft">{d.cards.travel.percent}% de {money(d.cards.travel.target)}</p></>) : <p className="mt-3 text-sm text-ink-soft">Ainda sem meta de viagem.</p>}</Link>
                <Link to="/planejamento" className="card"><div className="flex items-center gap-2 text-sm font-semibold text-brand"><PiggyBank className="h-4 w-4" /> Dinheiro disponível</div><p className={`amount mt-3 text-xl font-bold ${deficit ? "text-danger" : ""}`}>{money(d.cards.free_money)}</p><p className="text-xs text-ink-soft">Depois de despesas, dívidas e metas do mês</p></Link>
              </section>

              <section className="grid gap-4 lg:grid-cols-2">
                <div className="card">
                  <h2 className="mb-1 font-bold">Divisão das despesas compartilhadas</h2>
                  <p className="mb-4 text-xs text-ink-soft">Total do mês: {money(d.division.mode_total_shared)}</p>
                  {d.division.members.map((m) => (
                    <div key={m.user_id} className="mb-3 last:mb-0">
                      <div className="mb-1 flex justify-between text-sm"><span className="font-medium">{m.name}</span><span className="amount font-semibold">{money(m.share)}</span></div>
                      <Progress value={num(d.division.mode_total_shared) > 0 ? (num(m.share) / num(d.division.mode_total_shared)) * 100 : 0} />
                    </div>
                  ))}
                  <Link to="/divisao" className="mt-4 inline-block text-sm font-semibold text-brand-600 hover:underline">Ver acerto entre vocês</Link>
                </div>
                <div className="card">
                  <h2 className="mb-3 font-bold">Próximos vencimentos</h2>
                  {d.upcoming.length === 0 ? <p className="py-6 text-center text-sm text-ink-soft">Nenhuma conta pendente nos próximos 30 dias.</p> : (
                    <ul className="divide-y divide-ink/5">
                      {d.upcoming.map((e) => {
                        const late = e.due_date < todayISO();
                        return (
                          <li key={e.id} className="flex items-center gap-3 py-2.5">
                            <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{e.name}</p><p className="text-xs text-ink-soft">{e.owner_name} · {dateBR(e.due_date)} {late && <Badge tone="danger">Atrasada</Badge>}</p></div>
                            <span className="amount text-sm font-bold">{money(e.amount)}</span>
                            <button className="btn-soft !px-3 !py-1.5" disabled={pay.isPending} onClick={() => pay.mutate(e.id)}>Pagar</button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </section>

              <section className="grid gap-4 lg:grid-cols-2">
                <div className="card"><h2 className="mb-3 font-bold">Receitas versus despesas</h2>
                  <div className="h-60"><ResponsiveContainer><BarChart data={chart}><CartesianGrid vertical={false} stroke="#17302622" /><XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={12} /><YAxis hide /><Tooltip {...tip} /><Legend iconType="circle" /><Bar dataKey="Receitas" fill="#27856B" radius={[6, 6, 0, 0]} /><Bar dataKey="Despesas" fill="#C4504A" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer></div></div>
                <div className="card"><h2 className="mb-3 font-bold">Despesas por categoria</h2>
                  {cats.length === 0 ? <p className="py-16 text-center text-sm text-ink-soft">Sem despesas categorizadas neste mês.</p> : (
                    <div className="h-60"><ResponsiveContainer><PieChart><Pie data={cats} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={2}>{cats.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}</Pie><Tooltip {...tip} /><Legend iconType="circle" /></PieChart></ResponsiveContainer></div>)}</div>
                <div className="card"><h2 className="mb-3 font-bold">Evolução das metas</h2>
                  <div className="h-52"><ResponsiveContainer><LineChart data={evo}><CartesianGrid vertical={false} stroke="#17302622" /><XAxis dataKey="name" tickLine={false} axisLine={false} fontSize={12} /><YAxis hide /><Tooltip {...tip} /><Line type="monotone" dataKey="Contribuições" stroke="#D3A45E" strokeWidth={3} dot={{ r: 4 }} /></LineChart></ResponsiveContainer></div></div>
                <div className="card"><h2 className="mb-3 font-bold">Comparativo entre meses</h2>
                  <div className="h-52"><ResponsiveContainer><BarChart data={cmp} layout="vertical"><XAxis type="number" hide /><YAxis type="category" dataKey="name" tickLine={false} axisLine={false} width={100} fontSize={12} /><Tooltip {...tip} /><Bar dataKey="v" name="Despesas" radius={[0, 8, 8, 0]}><Cell fill="#9aa8a2" /><Cell fill="#174D40" /></Bar></BarChart></ResponsiveContainer></div></div>
                <div className="card lg:col-span-2"><h2 className="mb-3 font-bold">Participação no orçamento compartilhado</h2>
                  {part.length === 0 ? <p className="py-8 text-center text-sm text-ink-soft">Ainda não há despesas compartilhadas neste mês.</p> : (
                    <div className="h-52"><ResponsiveContainer><PieChart><Pie data={part} dataKey="value" nameKey="name" outerRadius={80} label={(e) => e.name}>{part.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}</Pie><Tooltip {...tip} /></PieChart></ResponsiveContainer></div>)}</div>
              </section>
              {deficit && <p className="flex items-center gap-2 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger"><AlertTriangle className="h-4 w-4" /> As saídas previstas superam as receitas deste mês. Vale revisar o planejamento.</p>}
              <Disclaimer>{d.disclaimer} Metas e reservas são valores planejados no aplicativo; nenhum dinheiro real é movimentado.</Disclaimer>
            </>
          );
        }}
      </Async>
    </div>
  );
}
