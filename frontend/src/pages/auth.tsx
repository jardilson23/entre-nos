import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Check, Eye, EyeOff, Lock, LucideIcon, Mail, ShieldCheck, User } from "lucide-react";
import { forwardRef, InputHTMLAttributes, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { z } from "zod";
import { Async, Field, useToast } from "../components/ui";
import { useAuth } from "../contexts/AuthContext";
import { AuthLayout } from "../layouts/AppLayout";
import { api } from "../services/api";
import { extractInviteToken } from "../utils/invite";

type IconInputProps = { id: string; icon: LucideIcon } & InputHTMLAttributes<HTMLInputElement>;

const IconInput = forwardRef<HTMLInputElement, IconInputProps>(function IconInput({ id, icon: Icon, ...rest }, ref) {
  return (
    <div className="relative">
      <Icon aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-white/60" />
      <input id={id} ref={ref} className="input pl-11" {...rest} />
    </div>
  );
});

const PasswordInput = forwardRef<HTMLInputElement, { id: string; show: boolean; onToggle: () => void } & InputHTMLAttributes<HTMLInputElement>>(
  function PasswordInput({ id, show, onToggle, ...rest }, ref) {
    return (
      <div className="relative">
        <Lock aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-white/60" />
        <input id={id} ref={ref} type={show ? "text" : "password"} className="input pl-11 pr-11" {...rest} />
        <button type="button" aria-label={show ? "Ocultar senha" : "Mostrar senha"} onClick={onToggle} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-white/60 hover:text-white">
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
    );
  },
);

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-[18px] w-[18px]" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/** Ainda não está ligado ao Google: avisa que chega em breve (veja docs/GOOGLE_LOGIN.md). */
function GoogleButton() {
  const toast = useToast();
  return (
    <>
      <div className="my-4 flex items-center gap-3 text-xs text-white/60"><span className="h-px flex-1 bg-white/15" />ou continue com<span className="h-px flex-1 bg-white/15" /></div>
      <button type="button" onClick={() => toast("Entrar com o Google chega em breve.")} className="flex w-full items-center justify-center gap-2.5 rounded-full bg-white px-4 py-3 text-sm font-semibold text-[#172C26] shadow-sm transition hover:bg-white/90">
        <GoogleIcon /> Continuar com Google
      </button>
    </>
  );
}

function PrivacyLine() {
  return <p className="mt-4 flex items-center justify-center gap-1.5 text-xs text-white/60"><ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Seus dados individuais são só seus.</p>;
}

const loginSchema = z.object({ email: z.string().min(1, "Informe o e-mail.").email("E-mail inválido."), password: z.string().min(1, "Informe a senha.") });

export function LoginPage() {
  const { me, signIn } = useAuth();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const invite = sp.get("convite");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema) });
  if (me) return <Navigate to="/" replace />;
  const onSubmit = handleSubmit(async (v) => {
    setErr("");
    try {
      const r = await api.post<{ access_token: string }>("/auth/login", v);
      await signIn(r.access_token);
      if (invite) await api.post(`/invitations/${invite}/accept`).catch(() => undefined);
      nav("/", { replace: true });
    } catch (e) {
      setErr((e as Error).message);
    }
  });
  return (
    <AuthLayout tall title="Que bom ter você de volta!" subtitle="Entre na sua conta para continuar nossa jornada.">
      <form onSubmit={onSubmit} className="space-y-3.5" noValidate>
        <Field label="E-mail" hideLabel error={errors.email?.message}>{(id) => <IconInput id={id} icon={Mail} type="email" autoComplete="email" placeholder="E-mail" {...register("email")} />}</Field>
        <Field label="Senha" hideLabel error={errors.password?.message}>{(id) => <PasswordInput id={id} show={show} onToggle={() => setShow(!show)} autoComplete="current-password" placeholder="Senha" {...register("password")} />}</Field>
        <div className="-mt-1 text-right"><Link to="/recuperar-senha" className="text-sm font-semibold text-brand-600 hover:underline">Esqueci a senha</Link></div>
        {err && <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger">{err}</p>}
        <button className="btn-primary w-full !py-3.5 text-[15px]" disabled={isSubmitting}>{isSubmitting ? "Entrando…" : <>Entrar <ArrowRight className="h-4 w-4" aria-hidden /></>}</button>
      </form>
      <GoogleButton />
      <p className="mt-5 text-center text-sm text-white/75">
        Ainda não tem uma conta? <Link to={invite ? `/convite/${invite}` : "/cadastro"} className="font-semibold text-brand-600 hover:underline">Criar conta</Link>
        <span aria-hidden> · </span><Link to="/convite" className="font-semibold text-brand-600 hover:underline">Tenho um convite</Link>
      </p>
      <PrivacyLine />
    </AuthLayout>
  );
}

const registerSchema = z.object({
  name: z.string().min(2, "Informe o nome completo."),
  email: z.string().min(1, "Informe o e-mail.").email("E-mail inválido."),
  password: z.string().min(8, "Use ao menos 8 caracteres.").regex(/[A-Za-z]/, "Inclua letras.").regex(/\d/, "Inclua números."),
  accept_terms: z.literal(true, { errorMap: () => ({ message: "É necessário aceitar os termos." }) }),
});

export function RegisterForm({ inviteToken }: { inviteToken?: string }) {
  const { signIn } = useAuth();
  const nav = useNavigate();
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const { register, handleSubmit, watch, formState: { errors, isSubmitting } } = useForm<z.infer<typeof registerSchema>>({ resolver: zodResolver(registerSchema) });
  const pw = watch("password") ?? "";
  const pwOk = pw.length >= 8 && /[A-Za-z]/.test(pw) && /\d/.test(pw);
  const onSubmit = handleSubmit(async (v) => {
    setErr("");
    try {
      const r = await api.post<{ access_token: string }>("/auth/register", { ...v, password_confirm: v.password, invite_token: inviteToken });
      await signIn(r.access_token);
      nav(inviteToken ? "/" : "/boas-vindas", { replace: true });
    } catch (e) {
      setErr((e as Error).message);
    }
  });
  return (
    <>
      <form onSubmit={onSubmit} className="space-y-3.5" noValidate>
        <Field label="Nome completo" hideLabel error={errors.name?.message}>{(id) => <IconInput id={id} icon={User} autoComplete="name" placeholder="Nome completo" {...register("name")} />}</Field>
        <Field label="E-mail" hideLabel error={errors.email?.message}>{(id) => <IconInput id={id} icon={Mail} type="email" autoComplete="email" placeholder="E-mail" {...register("email")} />}</Field>
        <div>
          <Field label="Senha" hideLabel error={errors.password?.message}>{(id) => <PasswordInput id={id} show={show} onToggle={() => setShow(!show)} autoComplete="new-password" placeholder="Senha" {...register("password")} />}</Field>
          <p data-ok={pwOk} className={`mt-2 flex items-center gap-1.5 text-xs ${pwOk ? "text-[#8fe0c4]" : "text-white/60"}`}><Check className="h-3.5 w-3.5" aria-hidden /> 8 ou mais caracteres, com letras e números</p>
        </div>
        <div>
          <label className="flex items-start gap-2.5 text-sm text-white/80"><input type="checkbox" className="mt-1 h-4 w-4" {...register("accept_terms")} /><span>Li e aceito os termos de uso e a política de privacidade (LGPD).</span></label>
          {errors.accept_terms && <p role="alert" className="mt-1 text-xs font-medium text-danger">{errors.accept_terms.message}</p>}
        </div>
        {err && <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger">{err}</p>}
        <button className="btn-primary w-full !py-3.5 text-[15px]" disabled={isSubmitting}>{isSubmitting ? "Criando conta…" : <>Criar conta <ArrowRight className="h-4 w-4" aria-hidden /></>}</button>
      </form>
      <GoogleButton />
    </>
  );
}

export function RegisterPage() {
  const { me } = useAuth();
  if (me) return <Navigate to="/" replace />;
  return (
    <AuthLayout title="Criar conta" subtitle="Leva menos de um minuto. Depois vocês convidam a pessoa parceira.">
      <RegisterForm />
      <p className="mt-5 text-center text-sm text-white/75">Já tem conta? <Link to="/entrar" className="font-semibold text-brand-600 hover:underline">Entrar</Link><span aria-hidden> · </span><Link to="/convite" className="font-semibold text-brand-600 hover:underline">Tenho um convite</Link></p>
    </AuthLayout>
  );
}

export function InviteCodePage() {
  const nav = useNavigate();
  const [value, setValue] = useState("");
  const [err, setErr] = useState("");
  const go = (e: React.FormEvent) => {
    e.preventDefault();
    const token = extractInviteToken(value);
    if (!token) return setErr("Isso não parece um link de convite. Cole o link completo que você recebeu.");
    nav(`/convite/${token}`);
  };
  return (
    <AuthLayout title="Tenho um convite" subtitle="Cole o link que a pessoa parceira enviou.">
      <form onSubmit={go} className="space-y-3.5" noValidate>
        <Field label="Link ou código do convite" hideLabel error={err}>{(id) => <IconInput id={id} icon={Mail} placeholder="Cole o link do convite" value={value} onChange={(e) => { setValue(e.target.value); setErr(""); }} />}</Field>
        <button className="btn-primary w-full !py-3.5 text-[15px]">Continuar <ArrowRight className="h-4 w-4" aria-hidden /></button>
      </form>
      <p className="mt-5 text-center text-sm text-white/75"><Link to="/entrar" className="font-semibold text-brand-600 hover:underline">Voltar para o login</Link></p>
    </AuthLayout>
  );
}

export function InvitePage() {
  const { token = "" } = useParams();
  const { me, refresh } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const q = useQuery({ queryKey: ["invite", token], queryFn: () => api.get<{ couple_name: string; inviter_name: string }>(`/invitations/${token}`), retry: false });
  const accept = async () => {
    try {
      await api.post(`/invitations/${token}/accept`);
      await refresh();
      nav("/", { replace: true });
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };
  return (
    <AuthLayout title="Você foi convidado(a)" subtitle="Entre no espaço financeiro compartilhado.">
      <Async q={q}>
        {(inv) => (
          <div>
            <div className="card mb-5 border border-brand-100 bg-brand-50/50"><p className="text-sm text-ink-soft">{inv.inviter_name} convidou você para</p><p className="text-lg font-bold text-brand">{inv.couple_name}</p></div>
            {me ? (
              me.couple ? <p className="text-sm text-ink-soft">Você já faz parte de um espaço.</p> : <button className="btn-primary w-full !py-3.5" onClick={accept}>Entrar no espaço</button>
            ) : (
              <>
                <RegisterForm inviteToken={token} />
                <p className="mt-5 text-center text-sm text-white/75">Já tem conta? <Link to={`/entrar?convite=${token}`} className="font-semibold text-brand-600 hover:underline">Entrar e aceitar</Link></p>
              </>
            )}
          </div>
        )}
      </Async>
      {q.isError && <p className="mt-4 text-sm text-ink-soft">Peça um novo link a quem convidou você.</p>}
    </AuthLayout>
  );
}

export function ForgotPage() {
  const [link, setLink] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<{ email: string }>({ resolver: zodResolver(z.object({ email: z.string().email("E-mail inválido.") })) });
  const onSubmit = handleSubmit(async (v) => {
    try {
      const r = await api.post<{ dev_reset_link?: string }>("/auth/forgot-password", v);
      setLink(r.dev_reset_link ?? null);
      setDone(true);
    } catch (e) { setErr((e as Error).message); }
  });
  return (
    <AuthLayout title="Recuperar senha" subtitle="Informe o e-mail da conta.">
      {done ? (
        <div className="space-y-3 text-sm">
          <p className="rounded-xl bg-brand-50 px-3.5 py-3 text-brand">Se o e-mail estiver cadastrado, o link de recuperação foi gerado.</p>
          {link ? (
            <p className="rounded-xl bg-gold-soft px-3.5 py-3 text-[#6f5119]">Modo desenvolvimento: ainda não há envio de e-mail. Use este link: <a className="break-all font-semibold underline" href={link}>{link}</a></p>
          ) : (<p className="text-ink-soft">O envio por e-mail ainda não está configurado nesta versão. Fale com o administrador do sistema.</p>)}
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <Field label="E-mail" hideLabel error={errors.email?.message}>{(id) => <IconInput id={id} icon={Mail} type="email" placeholder="E-mail" {...register("email")} />}</Field>
          {err && <p role="alert" className="text-sm font-medium text-danger">{err}</p>}
          <button className="btn-primary w-full !py-3.5" disabled={isSubmitting}>Gerar link de recuperação</button>
        </form>
      )}
      <p className="mt-5 text-center text-sm"><Link to="/entrar" className="font-semibold text-brand-600 hover:underline">Voltar para o login</Link></p>
    </AuthLayout>
  );
}

export function ResetPage() {
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const [err, setErr] = useState("");
  const schema = z.object({ password: z.string().min(8, "Use ao menos 8 caracteres.").regex(/[A-Za-z]/, "Inclua letras.").regex(/\d/, "Inclua números."), confirm: z.string() }).refine((v) => v.password === v.confirm, { path: ["confirm"], message: "As senhas não coincidem." });
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  const onSubmit = handleSubmit(async (v) => {
    try {
      await api.post("/auth/reset-password", { token: sp.get("token"), password: v.password });
      toast("Senha redefinida. Entre com a nova senha.");
      nav("/entrar", { replace: true });
    } catch (e) { setErr((e as Error).message); }
  });
  return (
    <AuthLayout title="Nova senha">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="Nova senha" error={errors.password?.message}>{(id) => <input id={id} type="password" autoComplete="new-password" className="input" {...register("password")} />}</Field>
        <Field label="Confirmar nova senha" error={errors.confirm?.message}>{(id) => <input id={id} type="password" autoComplete="new-password" className="input" {...register("confirm")} />}</Field>
        {err && <p role="alert" className="text-sm font-medium text-danger">{err}</p>}
        <button className="btn-primary w-full !py-3.5" disabled={isSubmitting}>Salvar nova senha</button>
      </form>
    </AuthLayout>
  );
}
