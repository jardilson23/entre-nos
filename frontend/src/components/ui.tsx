import { UseQueryResult } from "@tanstack/react-query";
import { AlertCircle, ChevronLeft, ChevronRight, Loader2, X } from "lucide-react";
import { createContext, ReactNode, useCallback, useContext, useEffect, useId, useState } from "react";
import { monthLabel, shiftMonth } from "../utils/format";

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-[28px]">{title}</h1>
        {subtitle && <p className="mt-1 max-w-xl text-sm text-ink-soft">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Field({ label, error, hint, hideLabel, children }: { label: string; error?: string; hint?: string; hideLabel?: boolean; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={hideLabel ? "sr-only" : "mb-1.5 block text-sm font-medium text-ink"}>{label}</label>
      {children(id)}
      {hint && !error && <p className="mt-1 text-xs text-ink-soft">{hint}</p>}
      {error && <p role="alert" className="mt-1 text-xs font-medium text-danger">{error}</p>}
    </div>
  );
}

export function Loading({ label = "Carregando…" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-2 py-16 text-sm text-ink-soft">
      <Loader2 className="h-4 w-4 animate-spin" /> {label}
    </div>
  );
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="card flex items-start gap-3 border border-danger/20 bg-danger-soft/60">
      <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
      <div className="text-sm">
        <p className="font-semibold text-danger">Não foi possível carregar</p>
        <p className="text-ink-soft">{error instanceof Error ? error.message : "Erro desconhecido."}</p>
        {onRetry && <button className="mt-2 font-semibold text-brand underline" onClick={onRetry}>Tentar de novo</button>}
      </div>
    </div>
  );
}

export function Async<T>({ q, children }: { q: UseQueryResult<T>; children: (d: T) => ReactNode }) {
  if (q.isLoading) return <Loading />;
  if (q.isError) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />;
  return <>{children(q.data as T)}</>;
}

export function Empty({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-xl2 border border-dashed border-ink/15 px-6 py-10 text-center">
      {icon && <div className="mb-3 rounded-full bg-brand-50 p-3 text-brand">{icon}</div>}
      <p className="font-semibold text-ink">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-ink-soft">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Modal({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className="rise max-h-[92dvh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 shadow-soft sm:max-w-lg sm:rounded-3xl sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">{title}</h2>
          <button aria-label="Fechar" className="btn-ghost !p-2" onClick={onClose}><X className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Progress({ value, tone = "brand" }: { value: number; tone?: "brand" | "gold" | "danger" }) {
  const color = tone === "gold" ? "bg-gold" : tone === "danger" ? "bg-danger" : "bg-brand-600";
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-ink/10" role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-full rounded-full ${color} transition-all duration-500`} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "ok" | "warn" | "danger" | "gold" }) {
  const tones = { neutral: "bg-ink/5 text-ink-soft", ok: "bg-brand-50 text-brand", warn: "bg-gold-soft text-[#8a6420]", danger: "bg-danger-soft text-danger", gold: "bg-gold-soft text-[#8a6420]" };
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${tones[tone]}`}>{children}</span>;
}

export function MonthPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="inline-flex items-center gap-1 rounded-xl bg-white p-1 shadow-soft" aria-label="Mês">
      <button aria-label="Mês anterior" className="btn-ghost !p-2" onClick={() => onChange(shiftMonth(value, -1))}><ChevronLeft className="h-4 w-4" /></button>
      <span className="min-w-[9.5rem] text-center text-sm font-semibold">{monthLabel(value)}</span>
      <button aria-label="Próximo mês" className="btn-ghost !p-2" onClick={() => onChange(shiftMonth(value, 1))}><ChevronRight className="h-4 w-4" /></button>
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div role="tablist" className="inline-flex rounded-xl bg-ink/5 p-1">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={value === o.value} onClick={() => onChange(o.value)}
          className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors ${value === o.value ? "bg-white text-brand shadow-sm" : "text-ink-soft hover:text-ink"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---- Toasts ----
type Toast = { id: number; text: string; tone: "ok" | "error" };
const ToastCtx = createContext<(text: string, tone?: Toast["tone"]) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, tone: Toast["tone"] = "ok") => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, text, tone }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 4000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4 lg:bottom-6">
        {items.map((t) => (
          <div key={t.id} role="status" className={`rise pointer-events-auto rounded-xl px-4 py-2.5 text-sm font-semibold shadow-soft ${t.tone === "ok" ? "bg-brand text-white" : "bg-danger text-white"}`}>{t.text}</div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export function Disclaimer({ children }: { children: ReactNode }) {
  return <p className="rounded-xl bg-gold-soft px-3.5 py-2.5 text-xs leading-relaxed text-[#6f5119]">{children}</p>;
}

export function Visibility({ value }: { value: "private" | "shared" }) {
  return value === "shared" ? <Badge tone="ok">Compartilhada</Badge> : <Badge>Só minha</Badge>;
}
