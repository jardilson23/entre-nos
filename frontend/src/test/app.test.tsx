import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ApiError, api, tokenStore } from "../services/api";
import { toDecimal, validMoney, money, shiftMonth, joinNames } from "../utils/format";
import { extractInviteToken } from "../utils/invite";
import { DASH, ME, mockApi, renderApp } from "./helpers";

describe("utilitários", () => {
  it("converte e valida valores monetários em formato brasileiro", () => {
    expect(toDecimal("1.234,50")).toBe("1234.50");
    expect(toDecimal("99,9")).toBe("99.90");
    expect(toDecimal("100")).toBe("100.00");
    expect(validMoney("0")).toBe(false);
    expect(validMoney("abc")).toBe(false);
    expect(validMoney("1.500,00")).toBe(true);
  });
  it("formata moeda, meses e nomes", () => {
    expect(money("1234.5").replace(/\s/g, " ")).toBe("R$ 1.234,50");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(joinNames(["José", "Ana"])).toBe("José e Ana");
  });
});

describe("cliente da API", () => {
  it("traduz erros de validação do servidor em mensagem legível", async () => {
    mockApi({ "POST /x": { status: 422, body: { detail: [{ msg: "Value error, As senhas não coincidem." }] } } });
    await expect(api.post("/x", {})).rejects.toMatchObject({ status: 422, message: "As senhas não coincidem." });
  });
  it("falha de rede vira mensagem amigável", async () => {
    (globalThis as unknown as { fetch: unknown }).fetch = () => Promise.reject(new TypeError("fail"));
    await expect(api.get("/y")).rejects.toBeInstanceOf(ApiError);
    await expect(api.get("/y")).rejects.toThrow(/conectar ao servidor/i);
  });
  it("envia o token no cabeçalho Authorization", async () => {
    let auth = "";
    (globalThis as unknown as { fetch: unknown }).fetch = async (_u: string, init: RequestInit) => { auth = (init.headers as Record<string, string>).Authorization; return new Response("{}"); };
    tokenStore.set("abc");
    await api.get("/z");
    expect(auth).toBe("Bearer abc");
  });
});

describe("navegação e autenticação", () => {
  it("redireciona visitante sem login para a tela de entrar", async () => {
    mockApi({});
    renderApp("/despesas");
    expect(await screen.findByRole("heading", { name: /que bom ter você de volta/i })).toBeInTheDocument();
  });
  it("usuário logado sem espaço vai para o onboarding", async () => {
    tokenStore.set("t");
    mockApi({ "GET /auth/me": { ...ME, couple: null } });
    renderApp("/");
    expect(await screen.findByRole("heading", { name: /bem-vindos ao entre nós/i })).toBeInTheDocument();
  });
  it("login: valida campos vazios, mostra erro da API e entra com sucesso", async () => {
    const user = userEvent.setup();
    let ok = false;
    mockApi({
      "POST /auth/login": () => (ok ? { access_token: "tok" } : { status: 401, body: { detail: "E-mail ou senha incorretos." } }),
      "GET /auth/me": () => (ok ? ME : { status: 401, body: { detail: "x" } }),
      "GET /dashboard": DASH, "GET /notifications": { unread: 0, items: [] },
    });
    renderApp("/entrar");
    await user.click(screen.getByRole("button", { name: /^entrar$/i }));
    expect(await screen.findByText("Informe o e-mail.")).toBeInTheDocument();
    expect(screen.getByText("Informe a senha.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("E-mail"), "j@x.com");
    await user.type(screen.getByLabelText("Senha"), "errada123");
    await user.click(screen.getByRole("button", { name: /^entrar$/i }));
    expect(await screen.findByText("E-mail ou senha incorretos.")).toBeInTheDocument();
    ok = true;
    await user.click(screen.getByRole("button", { name: /^entrar$/i }));
    expect(await screen.findByText(/vamos cuidar dos planos de vocês/i)).toBeInTheDocument();
  });
  it("alterna mostrar/ocultar senha", async () => {
    const user = userEvent.setup();
    mockApi({});
    renderApp("/entrar");
    const input = screen.getByLabelText("Senha");
    expect(input).toHaveAttribute("type", "password");
    await user.click(screen.getByRole("button", { name: /mostrar senha/i }));
    expect(input).toHaveAttribute("type", "text");
  });
});

describe("cadastro", () => {
  it("valida senha, confirmação e termos antes de chamar a API", async () => {
    const user = userEvent.setup();
    const calls = mockApi({});
    renderApp("/cadastro");
    await user.type(screen.getByLabelText("Nome completo"), "José Silva");
    await user.type(screen.getByLabelText("E-mail"), "invalido");
    await user.type(screen.getByLabelText("Senha"), "curta");
    await user.click(screen.getByRole("button", { name: /criar conta/i }));
    expect(await screen.findByText("E-mail inválido.")).toBeInTheDocument();
    expect(screen.getByText("Use ao menos 8 caracteres.")).toBeInTheDocument();
    expect(screen.getByText("É necessário aceitar os termos.")).toBeInTheDocument();
    expect(calls.filter((c) => c.key.includes("register"))).toHaveLength(0);
  });
  it("envia o cadastro válido e segue para o onboarding", async () => {
    const user = userEvent.setup();
    let registered = false;
    const calls = mockApi({
      "POST /auth/register": () => { registered = true; return { access_token: "tok" }; },
      "GET /auth/me": () => (registered ? { ...ME, couple: null } : { status: 401, body: { detail: "x" } }),
    });
    renderApp("/cadastro");
    await user.type(screen.getByLabelText("Nome completo"), "José Silva");
    await user.type(screen.getByLabelText("E-mail"), "j@x.com");
    await user.type(screen.getByLabelText("Senha"), "senha1234");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /criar conta/i }));
    expect(await screen.findByRole("heading", { name: /bem-vindos ao entre nós/i })).toBeInTheDocument();
    expect(calls.find((c) => c.key === "POST /auth/register")?.body).toMatchObject({ email: "j@x.com", accept_terms: true });
  });
});

describe("dados reais na tela", () => {
  const base = { "GET /auth/me": ME, "GET /notifications": { unread: 2, items: [] } };
  it("dashboard mostra saudação, resumo e vencimentos vindos da API", async () => {
    tokenStore.set("t");
    mockApi({ ...base, "GET /dashboard": DASH });
    renderApp("/");
    expect(await screen.findByText("Olá, José e Ana! Vamos cuidar dos planos de vocês?")).toBeInTheDocument();
    const summary = screen.getByLabelText("Resumo financeiro");
    expect(within(summary).getByText(/4\.000,00/)).toBeInTheDocument();
    expect(within(summary).getByText(/Saldo orçamentário estimado/)).toBeInTheDocument();
    expect(screen.getByText("Aluguel")).toBeInTheDocument();
    expect(screen.getAllByText(/não é saldo bancário/i).length).toBeGreaterThan(0);
  });
  it("dashboard vazio exibe estado vazio com ações", async () => {
    tokenStore.set("t");
    const zero = { ...DASH, summary: Object.fromEntries(Object.keys(DASH.summary).map((k) => [k, "0.00"])), cards: { ...DASH.cards, emergency: null, travel: null, debts: { open_total: "0.00", monthly: "0.00", count: 0 } }, upcoming: [] };
    mockApi({ ...base, "GET /dashboard": zero });
    renderApp("/");
    expect(await screen.findByText("Tudo em branco por aqui")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /cadastrar salário/i })).toBeInTheDocument();
  });
  it("mostra erro da API com opção de tentar de novo", async () => {
    tokenStore.set("t");
    mockApi({ ...base, "GET /dashboard": { status: 500, body: { detail: "Erro interno. Tente novamente." } } });
    renderApp("/");
    expect(await screen.findByText("Não foi possível carregar")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /tentar de novo/i })).toBeInTheDocument();
  });
  it("despesas: lista vazia e formulário valida valor antes de enviar", async () => {
    const user = userEvent.setup();
    tokenStore.set("t");
    const calls = mockApi({ ...base, "GET /expenses": [], "GET /categories": [{ id: "c1", name: "Moradia", is_default: true }], "GET /recurring": [], "GET /recurring/suggestions": [] });
    renderApp("/despesas");
    expect(await screen.findByText("Nenhuma despesa neste mês")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: /nova despesa/i })[0]);
    const dlg = await screen.findByRole("dialog");
    await user.click(within(dlg).getByRole("button", { name: /salvar despesa/i }));
    expect(await within(dlg).findByText("Dê um nome à despesa.")).toBeInTheDocument();
    expect(within(dlg).getByText("Informe um valor maior que zero.")).toBeInTheDocument();
    expect(calls.filter((c) => c.key === "POST /expenses")).toHaveLength(0);
  });
  it("despesas: envia valor em formato brasileiro como decimal exato", async () => {
    const user = userEvent.setup();
    tokenStore.set("t");
    const calls = mockApi({ ...base, "GET /expenses": [], "GET /categories": [], "GET /recurring": [], "GET /recurring/suggestions": [], "POST /expenses": { id: "n" } });
    renderApp("/despesas");
    await screen.findByText("Nenhuma despesa neste mês");
    await user.click(screen.getAllByRole("button", { name: /nova despesa/i })[0]);
    const dlg = await screen.findByRole("dialog");
    await user.type(within(dlg).getByLabelText("Nome"), "Aluguel");
    await user.type(within(dlg).getByLabelText("Valor (R$)"), "1.500,50");
    await user.click(within(dlg).getByRole("button", { name: /salvar despesa/i }));
    await waitFor(() => expect(calls.some((c) => c.key === "POST /expenses")).toBe(true));
    expect(calls.find((c) => c.key === "POST /expenses")?.body).toMatchObject({ name: "Aluguel", amount: "1500.50", visibility: "shared" });
  });
});

describe("layout responsivo", () => {
  it("renderiza navegação lateral (desktop) e inferior (celular) com as classes responsivas", async () => {
    tokenStore.set("t");
    mockApi({ "GET /auth/me": ME, "GET /notifications": { unread: 3, items: [] }, "GET /dashboard": DASH });
    renderApp("/");
    await screen.findByText(/vamos cuidar/i);
    expect(screen.getByLabelText("Navegação principal").className).toMatch(/hidden/);
    expect(screen.getByLabelText("Navegação principal").className).toMatch(/lg:flex/);
    expect(screen.getByLabelText("Navegação inferior").className).toMatch(/lg:hidden/);
    expect(within(screen.getByLabelText("Navegação inferior")).getAllByRole("link")).toHaveLength(5);
    expect(screen.getByLabelText(/notificações, 3 não lidas/i)).toBeInTheDocument();
  });
  it("sair da conta limpa a sessão", async () => {
    const user = userEvent.setup();
    tokenStore.set("t");
    mockApi({ "GET /auth/me": ME, "GET /notifications": { unread: 0, items: [] }, "GET /dashboard": DASH });
    renderApp("/");
    await screen.findByText(/vamos cuidar/i);
    await user.click(screen.getByRole("button", { name: /^sair$/i }));
    expect(await screen.findByRole("heading", { name: /que bom ter você de volta/i })).toBeInTheDocument();
    expect(tokenStore.get()).toBeNull();
  });
});

describe("telas de entrada (visual novo)", () => {
  const TOKEN = "abcDEF123456_-ghiJKL7890mnoPQR";
  it("extrai o código do convite de link completo, caminho ou código puro", () => {
    expect(extractInviteToken(`https://entrenos-web.onrender.com/convite/${TOKEN}`)).toBe(TOKEN);
    expect(extractInviteToken(`/convite/${TOKEN}?x=1`)).toBe(TOKEN);
    expect(extractInviteToken(`  ${TOKEN}  `)).toBe(TOKEN);
    expect(extractInviteToken("curto")).toBeNull();
    expect(extractInviteToken("")).toBeNull();
  });
  it("botão do Google aparece no login e avisa que chega em breve", async () => {
    const user = userEvent.setup();
    mockApi({});
    renderApp("/entrar");
    await user.click(screen.getByRole("button", { name: /continuar com google/i }));
    expect(await screen.findByText(/chega em breve/i)).toBeInTheDocument();
  });
  it("login tem atalhos para criar conta e para tenho um convite", () => {
    mockApi({});
    renderApp("/entrar");
    expect(screen.getByRole("link", { name: /criar conta/i })).toHaveAttribute("href", "/cadastro");
    expect(screen.getByRole("link", { name: /tenho um convite/i })).toHaveAttribute("href", "/convite");
    expect(screen.getByRole("link", { name: /esqueci a senha/i })).toBeInTheDocument();
  });
  it("cadastro tem só nome, e-mail e senha e mostra a checagem da senha ao vivo", async () => {
    const user = userEvent.setup();
    mockApi({});
    renderApp("/cadastro");
    expect(screen.queryByLabelText(/confirmar senha/i)).toBeNull();
    const rule = screen.getByText(/8 ou mais caracteres/i);
    expect(rule).toHaveAttribute("data-ok", "false");
    await user.type(screen.getByLabelText("Senha"), "abc");
    expect(rule).toHaveAttribute("data-ok", "false");
    await user.type(screen.getByLabelText("Senha"), "defg123");
    expect(rule).toHaveAttribute("data-ok", "true");
  });
  it("tenho um convite: cola o link, valida e abre o convite", async () => {
    const user = userEvent.setup();
    mockApi({ [`GET /invitations/${TOKEN}`]: { couple_name: "Nosso espaço", inviter_name: "José" } });
    renderApp("/convite");
    await user.type(screen.getByLabelText("Link ou código do convite"), "texto qualquer");
    await user.click(screen.getByRole("button", { name: /continuar/i }));
    expect(await screen.findByText(/não parece um link de convite/i)).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Link ou código do convite"));
    await user.type(screen.getByLabelText("Link ou código do convite"), `https://x.onrender.com/convite/${TOKEN}`);
    await user.click(screen.getByRole("button", { name: /continuar/i }));
    expect(await screen.findByRole("heading", { name: /você foi convidado/i })).toBeInTheDocument();
    expect(await screen.findByText("Nosso espaço")).toBeInTheDocument();
  });
});
