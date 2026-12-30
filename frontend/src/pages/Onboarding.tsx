import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Copy, Heart, Link2, Scale, Wallet } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { z } from "zod";
import { Field, Segmented, useToast } from "../components/ui";
import { useAuth } from "../contexts/AuthContext";
import { AuthLayout } from "../layouts/AppLayout";
import { api } from "../services/api";

const schema = z.object({
  name: z.string().min(2, "Dê um nome ao espaço."),
  income_reference: z.coerce.number({ invalid_type_error: "Informe um valor." }).min(0, "Não pode ser negativo."),
  salary_day: z.coerce.number().int().min(1, "Dia de 1 a 31.").max(31, "Dia de 1 a 31.").optional().or(z.literal("")),
  share_salary: z.boolean(),
});
type F = z.infer<typeof schema>;

export default function Onboarding() {
  const { me, refresh } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [step, setStep] = useState(me?.couple ? 4 : 1);
  const [mode, setMode] = useState<"equal" | "proportional">("equal");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const { register, handleSubmit, formState: { errors } } = useForm<F>({ resolver: zodResolver(schema), defaultValues: { name: "Nosso espaço", income_reference: 0, share_salary: true } });

  const create = handleSubmit(async (v) => {
    setBusy(true);
    try {
      await api.post("/couple", { name: v.name, split_mode: mode, income_reference: String(v.income_reference || 0) });
      if (v.income_reference > 0 && v.salary_day) {
        await api.post("/salary-schedules", { amount: String(v.income_reference), day_of_month: Number(v.salary_day), visibility: v.share_salary ? "shared" : "private" });
      }
      await refresh();
      setStep(4);
    } catch (e) { toast((e as Error).message, "error"); } finally { setBusy(false); }
  });
  const invite = async () => {
    try { const r = await api.post<{ link: string }>("/couple/invitations"); setLink(r.link); } catch (e) { toast((e as Error).message, "error"); }
  };
  const copy = async () => { await navigator.clipboard?.writeText(link); toast("Link copiado."); };

  return (
    <AuthLayout title={["", "Bem-vindos ao Entre Nós", "Nosso espaço", "Primeiros dados", "Convidar a pessoa parceira"][step]}>
      <ol className="mb-6 flex gap-1.5" aria-label={`Etapa ${step} de 4`}>{[1, 2, 3, 4].map((s) => <li key={s} className={`h-1.5 flex-1 rounded-full ${s <= step ? "bg-brand-600" : "bg-ink/10"}`} />)}</ol>
      {step === 1 && (
        <div className="space-y-5">
          <p className="text-ink-soft">Aqui cada um mantém a própria autonomia e os dois cuidam juntos do que é compartilhado. Vamos montar o espaço de vocês em poucos passos.</p>
          <ul className="space-y-3 text-sm">
            {[[Wallet, "Seus dados individuais são privados por padrão."], [Heart, "O que é compartilhado fica visível aos dois."], [Scale, "Vocês escolhem como dividir as contas."]].map(([I, t], i) => { const Icon = I as typeof Wallet; return <li key={i} className="flex items-center gap-3"><span className="rounded-lg bg-brand-50 p-2 text-brand"><Icon className="h-4 w-4" /></span>{t as string}</li>; })}
          </ul>
          <button className="btn-primary w-full" onClick={() => setStep(2)}>Começar</button>
        </div>
      )}
      {(step === 2 || step === 3) && (
        <form onSubmit={step === 2 ? (e) => { e.preventDefault(); setStep(3); } : create} className="space-y-5" noValidate>
          {step === 2 && (
            <>
              <Field label="Nome do espaço" error={errors.name?.message}>{(id) => <input id={id} className="input" {...register("name")} />}</Field>
              <div>
                <p className="mb-1.5 text-sm font-medium">Como dividir as despesas compartilhadas?</p>
                <Segmented value={mode} onChange={setMode} options={[{ value: "equal", label: "50/50" }, { value: "proportional", label: "Proporcional à renda" }]} />
                <p className="mt-2 text-xs text-ink-soft">Vocês podem mudar a regra geral ou ajustar conta por conta depois.</p>
              </div>
              <button className="btn-primary w-full">Continuar</button>
            </>
          )}
          {step === 3 && (
            <>
              <Field label="Sua renda mensal (R$)" hint="Usada na divisão proporcional. Só a proporção entre vocês é compartilhada." error={errors.income_reference?.message}>{(id) => <input id={id} inputMode="decimal" className="input" {...register("income_reference")} />}</Field>
              <Field label="Dia do recebimento do salário (opcional)" error={errors.salary_day?.message as string}>{(id) => <input id={id} inputMode="numeric" className="input" {...register("salary_day")} />}</Field>
              <label className="flex items-start gap-2.5 text-sm"><input type="checkbox" className="mt-1 h-4 w-4 accent-[#174D40]" {...register("share_salary")} /><span>Mostrar meu salário no painel do casal</span></label>
              <div className="flex gap-3"><button type="button" className="btn-ghost" onClick={() => setStep(2)}>Voltar</button><button className="btn-primary flex-1" disabled={busy}>{busy ? "Criando…" : "Criar nosso espaço"}</button></div>
            </>
          )}
        </form>
      )}
      {step === 4 && (
        <div className="space-y-5">
          <p className="text-sm text-ink-soft">Gere um link exclusivo para a pessoa parceira. Ele vale por 72 horas e só pode ser usado uma vez. Como não há envio de e-mail, copie e mande pelo canal que preferir.</p>
          {link ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2 rounded-xl bg-brand-50 p-3"><Link2 className="h-4 w-4 shrink-0 text-brand" /><input readOnly aria-label="Link de convite" value={link} className="min-w-0 flex-1 bg-transparent text-sm outline-none" onFocus={(e) => e.target.select()} /></div>
              <button className="btn-soft w-full" onClick={copy}><Copy className="h-4 w-4" /> Copiar link</button>
            </div>
          ) : (
            <button className="btn-soft w-full" onClick={invite}><Link2 className="h-4 w-4" /> Gerar link de convite</button>
          )}
          <button className="btn-primary w-full" onClick={() => nav("/", { replace: true })}><Check className="h-4 w-4" /> {link ? "Ir para o painel" : "Convidar depois"}</button>
        </div>
      )}
    </AuthLayout>
  );
}
