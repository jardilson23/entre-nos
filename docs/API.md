# API REST — Entre Nós

Base: `/api/v1` · Documentação interativa (Swagger): `http://localhost:8000/docs` · OpenAPI: `/openapi.json`

Autenticação: `Authorization: Bearer <token>` (obtido em `POST /auth/login` ou `/auth/register`).

Convenções: valores monetários trafegam como string decimal (`"1234.50"`); meses como `AAAA-MM` (`?month=`); datas ISO. Erros: `{"detail": "mensagem"}` (422 para validação). Dados individuais de outro integrante respondem **404**.

| Método | Rota | Grupo | Observação |
|---|---|---|---|
| POST | `/auth/forgot-password` | auth | Sem serviço de e-mail na v1: o link só é devolvido quando EXPOSE_RESET_LINK=true (desenvolvimento). |
| POST | `/auth/login` | auth |  |
| GET | `/auth/me` | auth |  |
| PUT | `/auth/me/notification-preferences` | auth |  |
| POST | `/auth/register` | auth |  |
| POST | `/auth/reset-password` | auth |  |
| GET | `/categories` | couple |  |
| POST | `/categories` | couple |  |
| PATCH | `/couple` | couple |  |
| POST | `/couple` | couple |  |
| POST | `/couple/invitations` | couple |  |
| PUT | `/couple/me/income-reference` | couple |  |
| GET | `/invitations/{token}` | couple |  |
| POST | `/invitations/{token}/accept` | couple |  |
| POST | `/assistant/ask` | insights |  |
| GET | `/audit` | insights |  |
| GET | `/calendar` | insights |  |
| GET | `/dashboard` | insights |  |
| GET | `/education` | insights |  |
| POST | `/education/{id}/complete` | insights |  |
| GET | `/notifications` | insights |  |
| POST | `/notifications/read-all` | insights |  |
| POST | `/notifications/{id}/read` | insights |  |
| GET | `/reports` | insights |  |
| GET | `/reviews` | insights |  |
| POST | `/reviews` | insights |  |
| GET | `/reviews/closing` | insights |  |
| POST | `/simulator/purchase` | insights |  |
| GET | `/expenses` | movimentações |  |
| POST | `/expenses` | movimentações |  |
| DELETE | `/expenses/{id}` | movimentações |  |
| PATCH | `/expenses/{id}` | movimentações |  |
| POST | `/expenses/{id}/pay` | movimentações |  |
| GET | `/incomes` | movimentações |  |
| POST | `/incomes` | movimentações |  |
| DELETE | `/incomes/{id}` | movimentações |  |
| PATCH | `/incomes/{id}` | movimentações |  |
| POST | `/incomes/{id}/confirm` | movimentações | Confirmação explícita: a chegada da data prevista nunca marca a receita como recebida. |
| GET | `/recurring` | movimentações |  |
| POST | `/recurring` | movimentações |  |
| POST | `/recurring/generate` | movimentações | Gera os lançamentos do mês uma única vez por recorrência (sem duplicar). |
| GET | `/recurring/suggestions` | movimentações | Despesas com o mesmo nome em 2+ meses distintos e ainda sem recorrência cadastrada. |
| DELETE | `/recurring/{id}` | movimentações |  |
| GET | `/salary-schedules` | movimentações |  |
| POST | `/salary-schedules` | movimentações |  |
| DELETE | `/salary-schedules/{id}` | movimentações |  |
| PATCH | `/salary-schedules/{id}` | movimentações |  |
| GET | `/settlements` | movimentações |  |
| GET | `/budgets` | planejamento |  |
| PUT | `/budgets` | planejamento |  |
| POST | `/budgets/approve` | planejamento |  |
| GET | `/budgets/history` | planejamento |  |
| POST | `/budgets/request-revision` | planejamento |  |
| POST | `/budgets/submit` | planejamento |  |
| GET | `/debts` | planejamento |  |
| POST | `/debts` | planejamento |  |
| POST | `/debts/planner` | planejamento |  |
| DELETE | `/debts/{id}` | planejamento |  |
| POST | `/debts/{id}/payments` | planejamento |  |
| GET | `/goals` | planejamento |  |
| POST | `/goals` | planejamento |  |
| DELETE | `/goals/{id}` | planejamento |  |
| GET | `/goals/{id}` | planejamento |  |
| PATCH | `/goals/{id}` | planejamento |  |
| POST | `/goals/{id}/contributions` | planejamento |  |

Gerado a partir das rotas registradas na aplicação.
