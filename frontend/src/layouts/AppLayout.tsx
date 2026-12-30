import { useQuery } from "@tanstack/react-query";
import { Bell, BookOpen, CalendarDays, CreditCard, FileBarChart, Home, LayoutGrid, LogOut, MessageCircle, PiggyBank, Receipt, Scale, Settings, Sparkles, Target, TrendingUp, Wallet, ClipboardCheck, Calculator } from "lucide-react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { api } from "../services/api";
import { joinNames } from "../utils/format";

export const NAV = [
  { to: "/", label: "Início", icon: Home, end: true },
  { to: "/movimentacoes", label: "Movimentações", icon: Wallet },
  { to: "/receitas", label: "Receitas", icon: TrendingUp },
  { to: "/despesas", label: "Despesas", icon: Receipt },
  { to: "/divisao", label: "Divisão de contas", icon: Scale },
  { to: "/dividas", label: "Dívidas", icon: CreditCard },
  { to: "/metas", label: "Metas", icon: Target },
  { to: "/planejamento", label: "Planejamento mensal", icon: PiggyBank },
  { to: "/calendario", label: "Calendário", icon: CalendarDays },
  { to: "/aprender", label: "Aprender juntos", icon: BookOpen },
  { to: "/revisao", label: "Revisão mensal", icon: ClipboardCheck },
  { to: "/simulador", label: "Simulador de compras", icon: Calculator },
  { to: "/relatorios", label: "Relatórios", icon: FileBarChart },
  { to: "/assistente", label: "Assistente", icon: MessageCircle },
  { to: "/configuracoes", label: "Configurações", icon: Settings },
];
const BOTTOM = [
  { to: "/", label: "Início", icon: Home, end: true },
  { to: "/movimentacoes", label: "Movimentos", icon: Wallet },
  { to: "/metas", label: "Metas", icon: Target },
  { to: "/planejamento", label: "Planejar", icon: PiggyBank },
  { to: "/mais", label: "Mais", icon: LayoutGrid },
];

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <svg viewBox="0 0 64 64" className="h-8 w-8" aria-hidden><circle cx="25" cy="32" r="14" fill="#27856B" /><circle cx="39" cy="32" r="14" fill="#D3A45E" fillOpacity=".92" /></svg>
      <span className={`text-lg font-extrabold tracking-tight ${light ? "text-white" : "text-brand"}`}>Entre Nós</span>
    </div>
  );
}

export default function AppLayout() {
  const { me, signOut } = useAuth();
  const loc = useLocation();
  const notif = useQuery({ queryKey: ["notifications", "badge"], queryFn: () => api.get<{ unread: number }>("/notifications", { unread_only: "true" }), refetchInterval: 60000 });
  const unread = notif.data?.unread ?? 0;
  const names = joinNames(me?.couple?.members.map((m) => m.name.split(" ")[0]) ?? []);

  return (
    <div className="min-h-full lg:grid lg:grid-cols-[272px_1fr]">
      <aside className="hidden bg-brand text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col" aria-label="Navegação principal">
        <div className="px-6 pb-4 pt-7"><Logo light /><p className="mt-1 text-xs text-white/60">Nossa vida. Nosso dinheiro.</p></div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end}
              className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${isActive ? "bg-white/12 text-white shadow-[inset_3px_0_0_#D3A45E]" : "text-white/70 hover:bg-white/8 hover:text-white"}`}>
              <Icon className="h-[18px] w-[18px]" /> {label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-white/10 p-4">
          <p className="truncate text-sm font-semibold">{me?.name}</p>
          <p className="truncate text-xs text-white/60">{me?.couple?.name}</p>
          <button onClick={signOut} className="mt-3 flex items-center gap-2 text-xs font-semibold text-white/70 hover:text-white"><LogOut className="h-4 w-4" /> Sair</button>
        </div>
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-ink/5 bg-paper/90 px-4 py-3 backdrop-blur lg:px-10" style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}>
          <div className="lg:hidden"><Logo /></div>
          <p className="hidden text-sm text-ink-soft lg:block">{names}</p>
          <NavLink to="/notificacoes" aria-label={`Notificações${unread ? `, ${unread} não lidas` : ""}`} className="relative rounded-xl bg-white p-2.5 shadow-soft">
            <Bell className="h-5 w-5 text-brand" />
            {unread > 0 && <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-gold px-1 text-[11px] font-bold text-ink">{unread > 9 ? "9+" : unread}</span>}
          </NavLink>
        </header>
        <main key={loc.pathname} className="rise mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-6 lg:px-10 lg:pb-12">
          <Outlet />
        </main>
        <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-ink/10 bg-white/95 backdrop-blur lg:hidden" style={{ paddingBottom: "env(safe-area-inset-bottom)" }} aria-label="Navegação inferior">
          {BOTTOM.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-semibold ${isActive ? "text-brand" : "text-ink-soft"}`}>
              <Icon className="h-5 w-5" /> {label}
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
}

export function MorePage() {
  const { signOut } = useAuth();
  return (
    <div>
      <h1 className="mb-4 text-2xl font-bold">Mais</h1>
      <div className="grid grid-cols-2 gap-3">
        {NAV.filter((n) => !["/", "/movimentacoes", "/metas", "/planejamento"].includes(n.to)).map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} className="card flex items-center gap-3 !p-4 text-sm font-semibold"><Icon className="h-5 w-5 text-brand-600" /> {label}</NavLink>
        ))}
      </div>
      <button onClick={signOut} className="btn-ghost mt-6 w-full"><LogOut className="h-4 w-4" /> Sair</button>
    </div>
  );
}

export function AuthLayout({ children, title, subtitle }: { children: React.ReactNode; title: string; subtitle?: string }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden overflow-hidden bg-brand p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <Logo light />
        <div>
          <div className="mb-8 flex" aria-hidden><span className="h-28 w-28 rounded-full bg-brand-600" /><span className="-ml-9 h-28 w-28 rounded-full bg-gold/90" /></div>
          <h2 className="max-w-md text-4xl font-extrabold leading-tight tracking-tight">Nossa vida.<br />Nosso dinheiro.</h2>
          <p className="mt-4 max-w-sm text-white/70">Cada um com a sua autonomia, os dois com o mesmo plano. Contas, metas e conversas financeiras em um só lugar.</p>
        </div>
        <p className="text-xs text-white/50">Sem integração bancária: vocês registram, vocês decidem.</p>
      </div>
      <div className="flex items-center justify-center px-5 py-10">
        <div className="w-full max-w-md">
          <div className="mb-8 lg:hidden"><Logo /></div>
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          {subtitle && <p className="mb-6 mt-1 text-sm text-ink-soft">{subtitle}</p>}
          {children}
        </div>
      </div>
    </div>
  );
}
