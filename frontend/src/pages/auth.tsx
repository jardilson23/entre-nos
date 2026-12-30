import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { Eye, EyeOff } from "lucide-react";
import { forwardRef, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { z } from "zod";
import { Async, Field, useToast } from "../components/ui";
import { useAuth } from "../contexts/AuthContext";
import { AuthLayout } from "../layouts/AppLayout";
import { api } from "../services/api";

const PasswordInput = forwardRef<HTMLInputElement, { id: string; show: boolean; onToggle: () => void } & React.InputHTMLAttributes<HTMLInputElement>>(
  function PasswordInput({ id, show, onToggle, ...rest }, ref) {
    return (
      <div className="relative">
        <input id={id} ref={ref} type={show ? "text" : "password"} className="input pr-11" {...rest} />
        <button type="button" aria-label={show ? "Ocultar senha" : "Mostrar senha"} onClick={onToggle} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-ink-soft hover:text-ink">
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
    );
  },
);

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
    <AuthLayout title="Que bom ver vocês por aqui" subtitle="Entre com a sua conta para continuar.">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="E-mail" error={errors.email?.message}>{(id) => <input id={id} type="email" autoComplete="email" className="input" {...register("email")} />}</Field>
        <Field label="Senha" error={errors.password?.message}>{(id) => <PasswordInput id={id} show={show} onToggle={() => setShow(!show)} autoComplete="current-password" {...register("password")} />}</Field>
        {err && <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger">{err}</p>}
        <button className="btn-primary w-full" disabled={isSubmitting}>{isSubmitting ? "Entrando…" : "Entrar"}</button>
        <div className="flex justify-between text-sm">
          <Link to="/recuperar-senha" className="font-semibold text-brand-600 hover:underline">Esqueci a senha</Link>
          <Link to={invite ? `/convite/${invite}` : "/cadastro"} className="font-semibold text-brand-600 hover:underline">Criar conta</Link>
        </div>
      </form>
    </AuthLayout>
  );
}

const registerSchema = z.object({
  name: z.string().min(2, "Informe o nome completo."),
  email: z.string().min(1, "Informe o e-mail.").email("E-mail inválido."),
  password: z.string().min(8, "Use ao menos 8 caracteres.").regex(/[A-Za-z]/, "Inclua letras.").regex(/\d/, "Inclua números."),
  password_confirm: z.string(),
  accept_terms: z.literal(true, { errorMap: () => ({ message: "É necessário aceitar os termos." }) }),
}).refine((v) => v.password === v.password_confirm, { path: ["password_confirm"], message: "As senhas não coincidem." });

export function RegisterForm({ inviteToken }: { inviteToken?: string }) {
  const { signIn } = useAuth();
  const nav = useNavigate();
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.infer<typeof registerSchema>>({ resolver: zodResolver(registerSchema) });
  const onSubmit = handleSubmit(async (v) => {
    setErr("");
    try {
      const r = await api.post<{ access_token: string }>("/auth/register", { ...v, invite_token: inviteToken });
      await signIn(r.access_token);
      nav(inviteToken ? "/" : "/boas-vindas", { replace: true });
    } catch (e) {
      setErr((e as Error).message);
    }
  });
  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <Field label="Nome completo" error={errors.name?.message}>{(id) => <input id={id} autoComplete="name" className="input" {...register("name")} />}</Field>
      <Field label="E-mail" error={errors.email?.message}>{(id) => <input id={id} type="email" autoComplete="email" className="input" {...register("email")} />}</Field>
      <Field label="Senha" hint="Mínimo de 8 caracteres, com letras e números." error={errors.password?.message}>{(id) => <PasswordInput id={id} show={show} onToggle={() => setShow(!show)} autoComplete="new-password" {...register("password")} />}</Field>
      <Field label="Confirmar senha" error={errors.password_confirm?.message}>{(id) => <PasswordInput id={id} show={show} onToggle={() => setShow(!show)} autoComplete="new-password" {...register("password_confirm")} />}</Field>
      <div>
        <label className="flex items-start gap-2.5 text-sm"><input type="checkbox" className="mt-1 h-4 w-4 accent-[#174D40]" {...register("accept_terms")} /><span>Li e aceito os termos de uso e a política de privacidade (LGPD).</span></label>
        {errors.accept_terms && <p role="alert" className="mt-1 text-xs font-medium text-danger">{errors.accept_terms.message}</p>}
      </div>
      {err && <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger">{err}</p>}
      <button className="btn-primary w-full" disabled={isSubmitting}>{isSubmitting ? "Criando conta…" : "Criar conta"}</button>
    </form>
  );
}

export function RegisterPage() {
  const { me } = useAuth();
  if (me) return <Navigate to="/" replace />;
  return (
    <AuthLayout title="Criar conta" subtitle="Comecem com a sua conta. Depois vocês convidam a pessoa parceira.">
      <RegisterForm />
      <p className="mt-5 text-center text-sm text-ink-soft">Já tem conta? <Link to="/entrar" className="font-semibold text-brand-600 hover:underline">Entrar</Link></p>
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
            <div className="card mb-6 border border-brand-100 bg-brand-50/50"><p className="text-sm text-ink-soft">{inv.inviter_name} convidou você para</p><p className="text-lg font-bold text-brand">{inv.couple_name}</p></div>
            {me ? (
              me.couple ? <p className="text-sm text-ink-soft">Você já faz parte de um espaço.</p> : <button className="btn-primary w-full" onClick={accept}>Entrar no espaço</button>
            ) : (
              <>
                <RegisterForm inviteToken={token} />
                <p className="mt-5 text-center text-sm text-ink-soft">Já tem conta? <Link to={`/entrar?convite=${token}`} className="font-semibold text-brand-600 hover:underline">Entrar e aceitar</Link></p>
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
          <Field label="E-mail" error={errors.email?.message}>{(id) => <input id={id} type="email" className="input" {...register("email")} />}</Field>
          {err && <p role="alert" className="text-sm font-medium text-danger">{err}</p>}
          <button className="btn-primary w-full" disabled={isSubmitting}>Gerar link de recuperação</button>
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
        <button className="btn-primary w-full" disabled={isSubmitting}>Salvar nova senha</button>
      </form>
    </AuthLayout>
  );
}
