# Lianance — Projeto de Banco de Dados (Elixir + Ecto + PostgreSQL)

## 1. Princípios Arquiteturais (Padrão Fintech)

1. **Precisão Monetária Absoluta (`bigint` em centavos):**
   - Nenhum valor financeiro usa `float`. Todos os montantes são armazenados em **centavos (`bigint`)** (ex.: `R$ 185,50` → `18550`) e taxas percentuais em **basis points (`integer`)** (ex.: `11,25% a.a.` → `1125`).
2. **Chaves Primárias `UUID` (`binary_id`):**
   - Todas as tabelas utilizam `UUID` como chave primária, evitando exposição de IDs sequenciais em APIs e facilitando sincronização distribuída / offline-first.
3. **Separação Estrita entre Realizado e Projetado:**
   - O livro-razão (`transactions`) guarda apenas eventos reais (efetivados ou agendados). Regras futuras vivem em `recurring_rules` e simulações "E se?" vivem em `projection_scenarios`.
4. **Suporte Nativo ao Cartão de Crédito Brasileiro:**
   - `credit_cards` modela `closing_day` (fechamento) e `due_day` (vencimento).
   - Compras parceladas são agrupadas em `installment_groups` e geram `N` registros em `transactions` com `billing_month` (`YYYY-MM`) pré-calculado e indexado.
5. **Idempotência para Open Finance & CSV:**
   - Índice único parcial `(user_id, external_id) WHERE external_id IS NOT NULL` impede duplicidade ao importar extratos bancários repetidamente.

---

## 2. Diagrama Entidade-Relacionamento (ERD)

```mermaid
erDiagram
    users ||--o{ accounts : owns
    users ||--o{ credit_cards : owns
    users ||--o{ categories : owns
    users ||--o{ installment_groups : owns
    users ||--o{ transactions : owns
    users ||--o{ recurring_rules : owns
    users ||--o{ financial_goals : owns
    users ||--o{ projection_scenarios : owns
    users ||--o{ balance_snapshots : owns

    accounts ||--o{ credit_cards : "default_payment_account"
    accounts ||--o{ transactions : "account_id / to_account_id"
    accounts ||--o{ recurring_rules : "account_id"
    accounts ||--o{ financial_goals : "linked_account_id"

    credit_cards ||--o{ installment_groups : "credit_card_id"
    credit_cards ||--o{ transactions : "credit_card_id"
    credit_cards ||--o{ recurring_rules : "credit_card_id"

    categories ||--o{ categories : "parent_id"
    categories ||--o{ transactions : "category_id"
    categories ||--o{ recurring_rules : "category_id"

    installment_groups ||--o{ transactions : "installment_group_id"
    recurring_rules ||--o{ transactions : "recurring_rule_id"

    users {
        uuid id PK
        citext email UK
        string name
        string currency
        bigint safety_threshold_cents
        string timezone
        utc_datetime inserted_at
        utc_datetime updated_at
    }

    accounts {
        uuid id PK
        uuid user_id FK
        string name
        string institution
        string type "checking|savings|investment|cash|debt"
        bigint balance_cents
        integer annual_yield_bps
        boolean include_in_liquidity
        string color
        utc_datetime archived_at
    }

    credit_cards {
        uuid id PK
        uuid user_id FK
        uuid default_payment_account_id FK
        string name
        string institution
        string brand
        bigint limit_cents
        smallint closing_day "1..28"
        smallint due_day "1..28"
        string color
        utc_datetime archived_at
    }

    categories {
        uuid id PK
        uuid user_id FK
        uuid parent_id FK
        string name
        string type "income|expense"
        string bucket "essential|lifestyle|savings|income"
        bigint monthly_budget_cents
        string color
        string icon
    }

    installment_groups {
        uuid id PK
        uuid user_id FK
        uuid credit_card_id FK
        string description
        bigint total_amount_cents
        smallint total_installments
        date purchase_date
    }

    transactions {
        uuid id PK
        uuid user_id FK
        uuid category_id FK
        uuid account_id FK
        uuid to_account_id FK
        uuid credit_card_id FK
        uuid installment_group_id FK
        uuid recurring_rule_id FK
        string description
        bigint amount_cents
        string type "income|expense|transfer"
        string status "cleared|pending"
        date occurred_on
        string billing_month "YYYY-MM"
        smallint installment_number
        string external_id
        text notes
        string_array tags
    }

    recurring_rules {
        uuid id PK
        uuid user_id FK
        uuid category_id FK
        uuid account_id FK
        uuid credit_card_id FK
        string description
        bigint amount_cents
        string type "income|expense"
        string frequency "weekly|biweekly|monthly|yearly"
        smallint day_of_month "1..28"
        date start_date
        date end_date
        boolean is_fixed
        boolean active
    }

    financial_goals {
        uuid id PK
        uuid user_id FK
        uuid linked_account_id FK
        string name
        bigint target_amount_cents
        bigint current_amount_cents
        bigint monthly_contribution_cents
        date deadline
        string priority "high|medium|low"
        string color
    }

    projection_scenarios {
        uuid id PK
        uuid user_id FK
        string name
        integer income_delta_bps
        integer variable_expense_cut_bps
        bigint extra_monthly_investment_cents
        integer annual_investment_return_bps
        integer annual_inflation_bps
        bigint one_time_event_amount_cents
        smallint one_time_event_month_offset
        string one_time_event_label
        smallint income_pause_months
    }

    balance_snapshots {
        uuid id PK
        uuid user_id FK
        date snapshot_date
        bigint liquid_balance_cents
        bigint invested_balance_cents
        bigint debt_balance_cents
        bigint net_worth_cents
    }
```

---

## 3. Estratégia de Índices e Integridade (PostgreSQL)

| Tabela | Índice / Constraint | Objetivo |
| :--- | :--- | :--- |
| `transactions` | `INDEX (user_id, occurred_on DESC)` | Extrato paginado e ordenação cronológica rápida |
| `transactions` | `INDEX (user_id, credit_card_id, billing_month)` | Cálculo instantâneo de faturas atuais e futuras |
| `transactions` | `INDEX (user_id, category_id, occurred_on)` | Agregação mensal de orçamentos (50/30/20) |
| `transactions` | `UNIQUE INDEX (user_id, external_id) WHERE external_id IS NOT NULL` | Evitar duplicatas em importações CSV / Open Finance |
| `transactions` | `CHECK (amount_cents > 0)` | Impedir lançamentos zerados ou negativos corrompidos |
| `credit_cards` | `CHECK (closing_day BETWEEN 1 AND 28 AND due_day BETWEEN 1 AND 28)` | Garantir datas válidas em todos os meses (incluindo fevereiro) |
| `balance_snapshots` | `UNIQUE INDEX (user_id, snapshot_date)` | 1 snapshot consolidado por dia por usuário |

---

## 4. Como subir o banco e rodar as migrations (Elixir)

```bash
# A partir da raiz do monorepo:

# 1. Subir PostgreSQL 16 via Docker
make db-up
# (ou: docker compose -f infra/docker-compose.yml up -d)

# 2. Instalar dependências Elixir, criar banco, rodar migrations e popular seeds
make api-setup
# (ou: cd apps/api && mix deps.get && mix ecto.setup)
```
