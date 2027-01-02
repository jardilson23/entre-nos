# Entre Nós — gestão financeira para casais

> Nossa vida. Nosso dinheiro.

Aplicação web completa: **React + Vite + TypeScript + Tailwind** (frontend), **FastAPI + SQLAlchemy 2 + Alembic** (backend) e **PostgreSQL 16**.

| Serviço | Endereço local |
|---|---|
| Frontend (dev) | http://localhost:5173 |
| API | http://localhost:8000 |
| Documentação interativa da API | http://localhost:8000/docs |
| Frontend via Docker Compose | http://localhost:8080 |

## 1. Pré-requisitos (Windows)

- [Python 3.12](https://www.python.org/downloads/) (marque "Add python.exe to PATH")
- [Node.js 20 ou 22 LTS](https://nodejs.org/)
- Banco: **Docker Desktop** *ou* PostgreSQL 16 instalado
- VS Code (opcional)

## 2. Opção A — tudo com Docker Compose (mais simples)

```powershell
cd entre-nos
Copy-Item .env.example .env
docker compose up --build
```

Abra http://localhost:8080. As migrations rodam sozinhas ao iniciar o backend.
Para carregar os dados de demonstração (em outro terminal):

```powershell
docker compose exec backend python -m app.seed
```

## 3. Opção B — desenvolvimento local (recomendado para editar o código)

### 3.1 Banco de dados

Com Docker:
```powershell
cd entre-nos
Copy-Item .env.example backend\.env
docker compose up -d db
```
Sem Docker (PostgreSQL instalado), crie usuário e bancos no `psql`:
```sql
CREATE USER entrenos WITH PASSWORD 'entrenos_dev' CREATEDB;
CREATE DATABASE entrenos OWNER entrenos;
CREATE DATABASE entrenos_test OWNER entrenos;
```
> Se a porta 5432 já estiver ocupada por outro PostgreSQL, ajuste `DATABASE_URL` em `backend\.env`.

### 3.2 Backend

```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1      # se bloquear: Set-ExecutionPolicy -Scope Process Bypass
pip install -r requirements-dev.txt
alembic upgrade head              # aplica as migrations
python -m app.seed                # (opcional) dados de DEMONSTRAÇÃO
uvicorn app.main:app --reload --port 8000
```

### 3.3 Frontend (outro terminal)

```powershell
cd frontend
npm install
npm run dev
```
O Vite encaminha `/api` para `http://localhost:8000` (proxy), então não há problema de CORS no desenvolvimento.

## 4. Dados de demonstração

`python -m app.seed` cria um casal **fictício** (marcado "[DEMO]") com salários de R$ 4.000 e R$ 2.000, despesas compartilhadas, reserva de emergência (R$ 3.000), viagem (R$ 2.400), uma dívida e uma despesa individual.
Nunca roda automaticamente e só mexe em contas `@entrenos.demo`. Para recriar: `python -m app.seed --reset`.

| Usuário | E-mail | Senha |
|---|---|---|
| José (demo) | jose@entrenos.demo | demo12345 |
| Ana (demo) | ana@entrenos.demo | demo12345 |

Com o banco vazio o sistema funciona normalmente: crie uma conta e siga o onboarding.

## 5. Testes

```powershell
# Backend (usa o banco entrenos_test; recria as tabelas a cada execução)
cd backend
.\.venv\Scripts\Activate.ps1
pytest -q

# Frontend
cd ..\frontend
npm test
npm run build      # typecheck + build de produção
```

## 6. Como usar (fluxo principal)

1. **Cadastro** → onboarding: nome do espaço, regra de divisão, renda de referência e salário.
2. **Convite**: copie o link (válido por 72 h, uso único) e envie à pessoa parceira, que cria a conta por ele.
3. Cadastrem **salários**, **despesas** (individuais ou compartilhadas), **dívidas** e **metas**.
4. Montem o **Planejamento mensal** e aprovem juntos.
5. Acompanhem **Dashboard**, **Calendário**, **Notificações**, **Relatórios** e façam a **Revisão mensal**.

## 7. Estrutura

```
entre-nos/
├── backend/        FastAPI · app/{api,core,models,schemas,services,repositories,tests} · alembic/
├── frontend/       React · src/{components,pages,layouts,hooks,services,contexts,types,utils}
├── docs/           PRD.md · DATABASE.md · API.md
├── docker-compose.yml · .env.example · .gitignore
```
Regras financeiras ficam em `backend/app/services/finance.py` (funções puras com `Decimal`) e `ledger.py`/`insights.py` (acesso a dados). Nada de regra financeira nos componentes React.

## 8. Segurança e privacidade

- Senhas com bcrypt; JWT assinado (`SECRET_KEY` em variável de ambiente — **troque em produção**).
- Convites e links de recuperação guardados apenas como hash SHA-256; convite de uso único com marcação atômica.
- Privacidade aplicada **no backend**: dados `private` do parceiro respondem 404; filtros por `couple_id` em todas as consultas.
- Alterações relevantes geram histórico (`audit_logs`). Logs de erro não incluem corpo das requisições.
- Login com limite de 5 tentativas erradas a cada 15 minutos (em memória, por processo).
- Com `ENVIRONMENT=production` a API recusa subir com `SECRET_KEY` padrão/curta, `EXPOSE_RESET_LINK=true` ou URLs sem HTTPS, e desativa `/docs`.

## 9. Produção e lojas de aplicativos

O banco local (Docker/PostgreSQL na sua máquina) é **só para desenvolvimento**. Para usuários reais o banco fica em um servidor gerenciado, e o app (web ou celular) fala apenas com a API por HTTPS, nunca direto com o banco. Para **testar de graça só entre vocês dois** (Render + Neon) e depois evoluir para produção e lojas, siga [`docs/DEPLOY.md`](docs/DEPLOY.md). O app já é um PWA instalável no celular.

## 10. Limitações conhecidas da v1 (honestidade)

- **Antes de publicar** (ver `docs/DEPLOY.md`): serviço de e-mail, exclusão de conta no app (exigida pelas lojas), política de privacidade e revisão de segurança.
- O botão **Continuar com Google** é visual: avisa "em breve". O passo a passo para ligar está em `docs/GOOGLE_LOGIN.md`.
- A foto das telas de entrada é `frontend/public/auth-bg.jpg` (pública, como todo arquivo do site). Para trocar, substitua o arquivo.
- **Sem e-mail**: a recuperação de senha devolve o link na tela só em modo desenvolvimento (`EXPOSE_RESET_LINK=true`).
- **Notificações** são geradas quando o app é aberto (painel/notificações), não por um agendador em segundo plano. Não há push/SMS/WhatsApp.
- **Receitas avulsas com recorrência** guardam o campo, mas só os **salários recorrentes** geram lançamentos automáticos.
- A interface permite criar, pagar/confirmar e excluir; **edição de registros existentes** está disponível na API (PATCH) mas ainda sem formulário de edição na tela.
- O token de sessão fica em `localStorage` (trade-off simples da v1); o limite de tentativas de login é em memória (com várias instâncias, use Redis).
- O bundle do frontend ainda não usa code-splitting (~840 kB).
- O assistente é determinístico (sem IA externa), por desenho.
- Nenhuma integração bancária: valores são lançados manualmente.
