# Publicação segura (produção e lojas de aplicativos)

# Parte 1 — Teste gratuito só para vocês dois (Render + Neon)

Arquitetura: **site** (Render, estático) → **API** (Render, plano gratuito) → **banco** (Neon, plano gratuito). Tudo com HTTPS, sem cartão de crédito.

## Limitações do plano gratuito (leia antes)
- A API **dorme após 15 minutos sem uso**; o primeiro acesso depois disso leva cerca de 1 minuto. Dica: abra `https://SUA-API.onrender.com/api/health` e espere responder antes de usar.
- O banco do Neon suspende após 5 minutos parado e volta sozinho (a primeira consulta fica um pouco mais lenta). Armazenamento: 1 GB, de sobra para dois usuários.
- **Não conte com backup automático.** Faça um backup manual de vez em quando (passo 8).
- Os limites mudam com o tempo: confira as páginas dos provedores se algo se comportar diferente.

## Passo a passo

**1. Colocar o código no GitHub** (o Render publica a partir de um repositório). Crie um repositório **privado** em github.com e, na pasta `entre-nos`:
```powershell
git init
git add .
git commit -m "Entre Nós v1"
git branch -M main
git remote add origin https://github.com/SEU-USUARIO/entre-nos.git
git push -u origin main
```
O `.gitignore` já impede o envio de `.env`, `node_modules` e `.venv`. Nunca suba senhas.

**2. Banco no Neon** (neon.com): crie uma conta e um projeto. Na tela "Connect", **desligue "Connection pooling"** para pegar a conexão **direta** e copie a connection string (começa com `postgresql://` e termina com `sslmode=require`). Guarde-a em segredo.

**3. Render** (render.com): *New → Blueprint*, conecte o GitHub e escolha o repositório. O Render lê o `render.yaml` e cria os dois serviços (`entrenos-api` e `entrenos-web`). Quando pedir as variáveis, preencha:
- `DATABASE_URL`: a connection string do Neon.
- `FRONTEND_URL` e `CORS_ORIGINS`: por enquanto `https://entrenos-web.onrender.com`.
- `VITE_API_URL`: por enquanto `https://entrenos-api.onrender.com/api/v1`.

**4. Conferir os endereços reais.** No painel do Render, veja a URL de cada serviço. Se o nome estava ocupado, o Render acrescenta um sufixo. Se as URLs forem diferentes do passo 3, corrija as três variáveis acima (sem barra no final; `VITE_API_URL` termina em `/api/v1`) e use *Manual Deploy* nos dois serviços, porque `VITE_API_URL` é gravada na hora do build do site.

**5. Testar.** Abra `https://SUA-API.onrender.com/api/health` (deve responder `{"status":"ok"}`) e depois o site. Crie a sua conta e faça o onboarding.

**6. Convidar sua esposa.** Em Configurações, gere o link de convite (ele já vem com o endereço do site), envie e peça que ela crie a conta por ele. O link vale 72 horas e só funciona uma vez.

**7. Fechar novos cadastros.** Depois que os dois tiverem conta, no Render defina na API `ALLOW_REGISTRATION=false`. Ninguém mais consegue criar conta pelo endereço público.

**8. Backup manual do banco** (precisa do PostgreSQL client instalado):
```powershell
pg_dump "SUA_CONNECTION_STRING_DO_NEON" -Fc -f entrenos-backup.dump
```

**9. Instalar no celular (PWA).**
- Android (Chrome): menu ⋮ → *Instalar app* (ou *Adicionar à tela inicial*).
- iPhone (Safari): botão Compartilhar → *Adicionar à Tela de Início*.

## Esqueceu a senha?
Como ainda não há envio de e-mail, a senha é redefinida por você (administrador). Na pasta `backend`, com o ambiente virtual ativo e apontando para o banco do Neon:
```powershell
$env:DATABASE_URL = "SUA_CONNECTION_STRING_DO_NEON"
python -m app.admin reset-password email@exemplo.com
```

## Segurança neste modo
- A API em produção se recusa a iniciar com chave padrão, URLs sem HTTPS ou recuperação de senha exposta.
- O site fica na internet pública: use senhas fortes e únicas. Enquanto o projeto não passar por uma revisão de segurança, trate como **teste** (use valores reais com cautela).
- Nunca coloque a connection string do banco no código ou em mensagens.

---

# Parte 2 — Produção de verdade e lojas de aplicativos

## Ideia central
```
Celular / navegador  ──HTTPS──▶  API (FastAPI)  ──conexão privada/SSL──▶  PostgreSQL gerenciado
```
- O banco **nunca** é acessado direto pelo app. Só a API fala com ele, e é a API que aplica login, privacidade entre os parceiros e isolamento entre casais.
- O banco local do Docker é para desenvolvimento. Em produção use um PostgreSQL gerenciado (backups automáticos, criptografia em repouso, SSL). Exemplos: Supabase, Neon, Railway, Render, AWS RDS, Google Cloud SQL.
- Qualquer um desses serve, porque o projeto só precisa de uma `DATABASE_URL` PostgreSQL. Confira no provedor: SSL (`?sslmode=require`) e o tipo de conexão (direta ou pooler) compatível com `psycopg`.

## Passo a passo
1. **Banco gerenciado**: crie o banco e copie a connection string para `DATABASE_URL` (com `sslmode=require`).
2. **API**: publique a pasta `backend` (há `Dockerfile`; o container roda `alembic upgrade head` e sobe o servidor) em um serviço com HTTPS, como Render, Railway, Fly.io ou Cloud Run.
3. **Variáveis de ambiente** (no painel do serviço, nunca no código):
   - `ENVIRONMENT=production`
   - `SECRET_KEY`: `python -c "import secrets; print(secrets.token_urlsafe(48))"`
   - `DATABASE_URL`, `FRONTEND_URL=https://...`, `CORS_ORIGINS=https://...`
   - `EXPOSE_RESET_LINK=false`
   Com `ENVIRONMENT=production` a API se recusa a iniciar se algo estiver inseguro.
4. **Frontend web**: `npm run build` e publique `dist/` (Vercel, Netlify, Cloudflare Pages). Aponte `/api` para a API (proxy/rewrite) ou defina `VITE_API_URL=https://api.seudominio.com/api/v1` antes do build.
5. **Domínio e HTTPS** nos dois lados.

## Se usar Supabase como banco
O Supabase expõe as tabelas do schema `public` por uma API REST própria. Como o Entre Nós usa **só** o PostgreSQL (via backend), ative RLS em todas as tabelas, sem políticas, para que ninguém consiga ler os dados por essa API. O backend conecta com o papel dono do banco e continua funcionando:
```sql
DO $$ DECLARE t record; BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP; END $$;
```
Teste o app depois de aplicar. Não coloque a chave `service_role` em nenhum app.

## Lojas de aplicativos (Google Play / App Store)
Hoje o Entre Nós é um **app web responsivo**. Caminhos para as lojas:
- **PWA** (instalável pelo navegador, sem loja) — o mais rápido para validar com usuários.
- **Capacitor** empacota este mesmo frontend como app Android/iOS. A API e o banco continuam no servidor.

Pendências específicas para lojas (ainda **não** implementadas):
- **Exclusão de conta dentro do app** (exigida pelas lojas) e exportação de dados (LGPD).
- **Política de privacidade e termos** publicados em uma URL.
- **Serviço de e-mail** para recuperação de senha.
- No app nativo, guardar o token em armazenamento seguro do sistema (Keychain/Keystore), em vez de `localStorage`.
- Apple exige conta de desenvolvedor paga e Mac para gerar o build iOS.

## Antes de ter usuários reais
- [ ] Backups automáticos do banco e teste de restauração
- [ ] Rate limit em Redis se houver mais de uma instância
- [ ] Monitoramento de erros e logs sem dados financeiros
- [ ] Revisão de segurança independente do código e da infraestrutura
- [ ] Revisão jurídica da política de privacidade (LGPD)
