# Banco de dados — Entre Nós

PostgreSQL 16 · SQLAlchemy 2 · migrations Alembic (`backend/alembic`). Identificadores UUID; valores monetários `NUMERIC(14,2)`; `created_at`/`updated_at` onde aplicável.

Isolamento: toda tabela financeira tem `couple_id`; as consultas sempre filtram pelo casal do usuário autenticado. Itens com `visibility='private'` só são lidos pelo `owner_id`.

Total de tabelas: 22

## `educational_contents`

| Coluna | Tipo | Restrições |
|---|---|---|
| `id` | UUID | PK |
| `slug` | VARCHAR(80) | único, obrigatório |
| `title` | VARCHAR(160) | obrigatório |
| `description` | VARCHAR(300) | obrigatório |
| `body` | TEXT | obrigatório |
| `minutes` | INTEGER | obrigatório |
| `challenge` | TEXT |  |
| `position` | INTEGER | obrigatório |
| `created_at` | DATETIME | obrigatório |
| `updated_at` | DATETIME | obrigatório |

## `users`

| Coluna | Tipo | Restrições |
|---|---|---|
| `id` | UUID | PK |
| `name` | VARCHAR(120) | obrigatório |
| `email` | VARCHAR(255) | único, obrigatório |
| `password_hash` | VARCHAR(255) | obrigatório |
| `accepted_terms_at` | DATETIME |  |
| `notification_prefs` | JSONB | obrigatório |
| `created_at` | DATETIME | obrigatório |
| `updated_at` | DATETIME | obrigatório |

## `couples`

| Coluna | Tipo | Restrições |
|---|---|---|
| `id` | UUID | PK |
| `name` | VARCHAR(120) | obrigatório |
| `split_mode` | VARCHAR(20) | obrigatório |
| `created_by` | UUID | FK → users, obrigatório |
| `plan` | VARCHAR(20) | obrigatório |
| `created_at` | DATETIME | obrigatório |
| `updated_at` | DATETIME | obrigatório |

## `educational_progress`

| Coluna | Tipo | Restrições |
|---|---|---|
| `id` | UUID | PK |
| `user_id` | UUID | FK → users, obrigatório |
| `content_id` | UUID | FK → educational_contents, obrigatório |
| `completed_at` | DATETIME |  |
| `challenge_done` | BOOLEAN | obrigatório |
| `created_at` | DATETIME | obrigatório |
| `updated_at` | DATETIME | obrigatório |

Único composto: `user_id, content_id`

## `password_reset_tokens`

| Coluna | Tipo | Restrições |
|---|---|---|
| `id` | UUID | PK |
| `user_id` | UUID | FK → users, obrigatório |
| `token_hash` | VARCHAR(64) | único, obrigatório |
| `expires_at` | DATETIME | obrigatório |
| `used_at` | DATETIME |  |
| `created_at` | DATETIME | obrigatório |
| `updated_at` | DATETIME | obrigatório |

## `audit_logs`

| Coluna | Tipo | Restrições |
|---|---|---|
| `id` | UUID | PK |
| `couple_id` | UUID | FK → couples, obrigatório |
| `user_id` | UUID | FK → users |
| `entity` | VARCHAR(40) | obrigatório |
| `entity_id` | VARCHAR(40) | obrigatório |
| `action` | VARCHAR(30) | obrigatório |
| `detail` | JSONB | obrigatório |
| `visibility` | VARCHAR(10) | obrigatório |
| `created_by_user` | UUID |  |
| `created_at` | DATETIME | obrigatório |

## `categories`

| Coluna | Tipo | Restrições |
|---|---|---|
| `id` | UUID | PK |
| `couple_id` | UUID | FK → couples, obrigatório |
| `name` | VARCHAR(60) | obrigatório |
| `is_default` | BOOLEAN | obrigatório |
| `created_at` | DATETIME | obrigatório |
| `updated_at` | DATETIME | obrigatório |

Único composto: `couple_id, name`

## `couple_invitations`

| Coluna | Tipo | Restrições |
|---|---|---|
| `id` | UUID | PK |
| `couple_id` | UUID | FK → couples, obrigatório |
| `token_hash` | VARCHAR(64) | único, obrigatório |
| `created_by` | UUID | FK → users, obrigatório |
| `expires_at` | DATETIME | obrigatório |
| `used_at` | DATETIME |  |
| `used_by` | UUID | FK → users |
| `revoked` | BOOLEAN | obrigatório |
| `created_at` | DATETIME | obrigatório |
| `updated_at` | DATETIME | obrigatório |

## `couple_memberships`

| Coluna | Tipo | Restrições |
|---|---|---|
| `id` | UUID | PK |
| `couple_id` | UUID | FK → couples, obrigatório |
| `user_id` | UUID | FK → users, obrigatório |
| `role` | VARCHAR(20) | obrigatório |
| `income_reference` | NUMERIC(14, 2) | obrigatório |
| `created_at` | DATETIME | obrigatório |
| `updated_at` | DATETIME | obrigatório |

## `debts`

| Coluna | Tipo | Restrições |
|---|---|---|
| `id` | UUID | PK |
| `couple_id` | UUID | FK → couples, obrigatório |
| `owner_id` | UUID | FK → users, obrigatório |
| `description` | VARCHAR(160) | obrigatório |
| `creditor` | VARCHAR(120) | obrigatório |
| `purpose` | VARCHAR(20) | obrigatório |
| `original_amount` | NUMERIC(14, 2) | obrigatório |
| `balance` | NUMERIC(14, 2) | obrigatório |
| `installments_total` | INTEGER | obrigatório |
| `installments_paid` | INTEGER | obrigatório |
| `installment_amount` | NUMERIC(14, 2) | obrigatório |
| `interest_rate_monthly` | NUMERIC(7, 4) | obrigatório |
| `next_due_date` | DATE |  |
| `status` | VARCHAR(20) | obrigatório |
| `visibility` | VARCHAR(10) | obrigatório |
| `created_at` | DATETIME | obrigatório |
| `updated_at` | DATETIME | obrigatório |

## `financial_reviews`

| Coluna | Tipo | Restrições |
|---|---|---|
| `id` | UUID | PK |
| `couple_id` | UUID | FK → couples, obrigatório |
| `created_by` | UUID | FK → users, obrigatório |
| `month` | VARCHAR(7) | obrigatório |
| `goals_next_month` | TEXT |  |
| `attention_points` | TEXT |  |
| `notes` | TEXT |  |
| `snapshot` | JSONB | obrigatório |
| `created_at` | DATETIME | obrigatório |
| `updated_at` | DATETIME | obrigatório |

## `goals`

| Coluna | Tipo | Restrições |
|---|---|---|
| `id` | UUID | PK |
| `couple_id` | UUID | FK → couples, obrigatório |
| `created_by` | UUID | FK → users, obrigatório |
| `name` | VARCHAR(120) | obrigatório |
| `kind` | VARCHAR(30) | obrigatório |
| `description` | TEXT |  |
| `target_amount` | NUMERIC(14, 2) | obrigatório |
| `deadline` | DATE |  |
| `monthly_contribution` | NUMERIC(14, 2) | obrigatório |
| `created_at` | DATETIME | obrigatório |
| `updated_at` | DATETIME | obrigatório |

## `monthly_budgets`

| Coluna | Tipo | Restrições |
|---|---|---|
| `id` | UUID | PK |
| `couple_id` | UUID | FK → couples, obrigatório |
| `month` | VARCHAR(7) | obrigatório |
| `total_income` | NUMERIC(14, 2) | obrigatório |
| `status` | VARCHAR(24) | obrigatório |
| `approvals` | JSONB | obrigatório |
| `created_at` | DATETIME | obrigatório |
| `updated_at` | DATETIME | obrigatório |

Único composto: `couple_id, month`

## `notifications`

| Coluna | Tipo | Restrições |
|---|---|---|
| `id` | UUID | PK |
| `user_id` | UUID | FK → users, obrigatório |
| `couple_id` | UUID | FK → couples |
| `type` | VARCHAR(40) | obrigatório |
| `title` | VARCHAR(160) | obrigatório |
| `body` | TEXT | obrigatório |
| `link` | VARCHAR(120) |  |
| `dedupe_key` | VARCHAR(160) |  |
| `read_at` | DATETIME |  |
| `created_at` | DATETIME | obrigatório |
| `updated_at` | DATETIME | obrigatório |

Único composto: `user_id, dedupe_key`

## `salary_schedules`

| Coluna | Tipo | Restrições |
|---|---|---|
| `id` | UUID | PK |
| `couple_id` | UUID | FK → couples, obrigatório |
| `user_id` | UUID | FK → users, obrigatório |
| `description` | VARCHAR(120) | obrigatório |
| `amount` | NUMERIC(14, 2) | obrigatório |
| `day_of_month` | INTEGER | obrigatório |
| `active` | BOOLEAN | obrigatório |
| `visibility` | VARCHAR(10) | obrigatório |
| `created_at` | DATETIME | obrigatório |
| `updated_at` | DATETIME | obrigatório |

## `budget_allocations`

| Coluna | Tipo | Restrições |
|---|---|---|
| `id` | UUID | PK |
| `budget_id` | UUID | FK → monthly_budgets, obrigatório |
| `bucket` | VARCHAR(30) | obrigatório |
| `label` | VARCHAR(80) | obrigatório |
| `amount` | NUMERIC(14, 2) | obrigatório |
| `split` | JSONB | obrigatório |

## `debt_payments`

| Coluna | Tipo | Restrições |
|---|---|---|
| `id` | UUID | PK |
| `debt_id` | UUID | FK → debts, obrigatório |
| `paid_by` | UUID | FK → users, obrigatório |
| `amount` | NUMERIC(14, 2) | obrigatório |
| `paid_on` | DATE | obrigatório |
| `created_at` | DATETIME | obrigatório |
| `updated_at` | DATETIME | obrigatório |

## `goal_contributions`

| Coluna | Tipo | Restrições |
|---|---|---|
| `id` | UUID | PK |
| `goal_id` | UUID | FK → goals, obrigatório |
| `user_id` | UUID | FK → users, obrigatório |
| `amount` | NUMERIC(14, 2) | obrigatório |
| `contributed_on` | DATE | obrigatório |
| `created_at` | DATETIME | obrigatório |
| `updated_at` | DATETIME | obrigatório |

## `incomes`

| Coluna | Tipo | Restrições |
|---|---|---|
| `id` | UUID | PK |
| `couple_id` | UUID | FK → couples, obrigatório |
| `owner_id` | UUID | FK → users, obrigatório |
| `description` | VARCHAR(160) | obrigatório |
| `kind` | VARCHAR(30) | obrigatório |
| `amount` | NUMERIC(14, 2) | obrigatório |
| `expected_date` | DATE | obrigatório |
| `received_date` | DATE |  |
| `status` | VARCHAR(20) | obrigatório |
| `recurrence` | VARCHAR(20) | obrigatório |
| `visibility` | VARCHAR(10) | obrigatório |
| `schedule_id` | UUID | FK → salary_schedules |
| `schedule_month` | VARCHAR(7) |  |
| `created_at` | DATETIME | obrigatório |
| `updated_at` | DATETIME | obrigatório |

Único composto: `schedule_id, schedule_month`

Índice: `ix_income_couple_date` (couple_id, expected_date)

## `recurring_transactions`

| Coluna | Tipo | Restrições |
|---|---|---|
| `id` | UUID | PK |
| `couple_id` | UUID | FK → couples, obrigatório |
| `owner_id` | UUID | FK → users, obrigatório |
| `name` | VARCHAR(160) | obrigatório |
| `amount` | NUMERIC(14, 2) | obrigatório |
| `category_id` | UUID | FK → categories |
| `day_of_month` | INTEGER | obrigatório |
| `visibility` | VARCHAR(10) | obrigatório |
| `split_mode` | VARCHAR(20) | obrigatório |
| `active` | BOOLEAN | obrigatório |
| `created_at` | DATETIME | obrigatório |
| `updated_at` | DATETIME | obrigatório |

## `expenses`

| Coluna | Tipo | Restrições |
|---|---|---|
| `id` | UUID | PK |
| `couple_id` | UUID | FK → couples, obrigatório |
| `owner_id` | UUID | FK → users, obrigatório |
| `name` | VARCHAR(160) | obrigatório |
| `amount` | NUMERIC(14, 2) | obrigatório |
| `category_id` | UUID | FK → categories |
| `due_date` | DATE | obrigatório |
| `paid_date` | DATE |  |
| `payment_method` | VARCHAR(40) |  |
| `recurrence` | VARCHAR(20) | obrigatório |
| `status` | VARCHAR(20) | obrigatório |
| `notes` | TEXT |  |
| `visibility` | VARCHAR(10) | obrigatório |
| `split_mode` | VARCHAR(20) | obrigatório |
| `recurring_id` | UUID | FK → recurring_transactions |
| `recurring_month` | VARCHAR(7) |  |
| `created_at` | DATETIME | obrigatório |
| `updated_at` | DATETIME | obrigatório |

Único composto: `recurring_id, recurring_month`

Índice: `ix_expense_couple_due` (couple_id, due_date)

## `expense_splits`

| Coluna | Tipo | Restrições |
|---|---|---|
| `id` | UUID | PK |
| `expense_id` | UUID | FK → expenses, obrigatório |
| `user_id` | UUID | FK → users, obrigatório |
| `amount` | NUMERIC(14, 2) | obrigatório |

Único composto: `expense_id, user_id`
