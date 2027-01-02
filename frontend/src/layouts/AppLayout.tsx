import { useQuery } from "@tanstack/react-query";
import { Bell, BookOpen, Heart, CalendarDays, CreditCard, FileBarChart, Home, LayoutGrid, LogOut, MessageCircle, PiggyBank, Receipt, Scale, Settings, Sparkles, Target, TrendingUp, Wallet, ClipboardCheck, Calculator } from "lucide-react";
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
      <Heart aria-hidden strokeWidth={1.75} className={`h-7 w-7 ${light ? "text-[#8fe0c4]" : "text-brand-600"}`} />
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
      <aside className="hidden bg-gradient-to-b from-[#1b5b4a] via-brand to-[#0e3128] text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col" aria-label="Navegação principal">
        <div className="px-6 pb-4 pt-7"><Logo light /><p className="mt-1 text-xs text-white/60">Nossa vida. Nosso dinheiro.</p></div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end}
              className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${isActive ? "bg-white/[.13] text-white shadow-[inset_3px_0_0_#D3A45E]" : "text-white/70 hover:bg-white/[.07] hover:text-white"}`}>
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
        <main key={loc.pathname} className="mx-auto w-full max-w-6xl flex-1 px-4 pb-32 pt-6 lg:px-10 lg:pb-12">
          <Outlet />
        </main>
        <nav className="fixed inset-x-3 z-40 grid grid-cols-5 rounded-[22px] border border-white/70 bg-white/80 p-1.5 shadow-[0_18px_44px_-14px_rgba(23,44,38,.4)] backdrop-blur-xl lg:hidden" style={{ bottom: "calc(0.75rem + env(safe-area-inset-bottom))" }} aria-label="Navegação inferior">
          {BOTTOM.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className="flex flex-col items-center gap-0.5 rounded-2xl py-2 text-[11px] font-semibold">
              {({ isActive }) => (
                <>
                  <span className={`grid h-8 w-12 place-items-center rounded-full transition-colors ${isActive ? "bg-brand text-white" : "text-ink-soft"}`}><Icon className="h-[18px] w-[18px]" /></span>
                  <span className={isActive ? "text-brand" : "text-ink-soft"}>{label}</span>
                </>
              )}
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

/** Telas de entrada. Celular: foto no topo e painel escuro embaixo. Computador: foto à esquerda, painel à direita. */
export function AuthLayout({ children, title, subtitle, tall = false }: { children: React.ReactNode; title: string; subtitle?: string; tall?: boolean }) {
  return (
    <div className="auth-dark relative isolate min-h-dvh overflow-x-hidden bg-[#0a2a22] lg:grid lg:grid-cols-[1.1fr_1fr]" style={{ ["--banner" as string]: tall ? "58dvh" : "32dvh" }}>
      <div aria-hidden className="auth-photo absolute inset-x-0 top-0 -z-10 h-[var(--banner)] lg:hidden" />
      <div aria-hidden className="absolute inset-x-0 top-0 -z-10 h-[var(--banner)] bg-gradient-to-b from-[#0a2a22]/0 via-[#0a2a22]/40 to-[#0a2a22] lg:hidden" />
      <aside className="relative hidden overflow-hidden lg:block">
        <div aria-hidden className="auth-photo absolute inset-0" />
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-[#06201a]/90 via-[#06201a]/10 to-transparent" />
        <div className="absolute inset-x-12 bottom-12 text-white">
          <p className="max-w-md text-5xl font-extrabold leading-[1.05] tracking-tight">Nossa vida.<br />Nosso dinheiro.</p>
          <p className="mt-4 max-w-sm text-lg text-white/80">Cada um com a sua autonomia, os dois com o mesmo plano.</p>
        </div>
      </aside>
      <main className="relative flex min-h-dvh flex-col justify-end px-5 pb-8 pt-[calc(var(--banner)-9.5rem)] lg:justify-center lg:px-16 lg:py-12">
        <div className="mx-auto w-full max-w-md">
          <Logo light />
          <h1 className="mt-5 text-[28px] font-extrabold leading-tight tracking-tight lg:text-[32px]">{title}</h1>
          {subtitle && <p className="mt-1.5 text-[15px] leading-snug text-white/75">{subtitle}</p>}
          <div className="mt-5 rounded-3xl border border-white/15 bg-[#0a2a22]/60 p-5 backdrop-blur-xl lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">{children}</div>
        </div>
      </main>
    </div>
  );
}
