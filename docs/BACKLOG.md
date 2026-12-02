# FinVista — Product Backlog & Critérios de Aceite

Este documento organiza o backlog completo do monorepo **FinVista** (`apps/web` em React/TypeScript + `apps/api` em Elixir/Ecto/PostgreSQL), estruturado por **Épicos**, **Prioridade**, **Tamanho** e **Critérios de Aceite verificáveis**.

---

## Governança do Backlog

### Legenda de Prioridade & Estimativa
- **P0 (Crítico / MVP):** Essencial para o funcionamento central em produção.
- **P1 (Alto / V1):** Diferenciais principais de controle e projeções.
- **P2 (Médio / V2):** Automação avançada, escala e conveniência.
- **Tamanho:** `S` (até 1 dia) · `M` (2–3 dias) · `L` (4–5 dias).

### Definition of Ready (DoR)
Uma história só entra em Sprint quando possui:
- [ ] Objetivo de negócio claro (*Como / Quero / Para*).
- [ ] Critérios de aceite testáveis (cenários positivos e de erro).
- [ ] Contrato de dados/API ou impacto em banco de dados mapeado.

### Definition of Done (DoD)
Uma história só é concluída quando:
- [ ] Código revisado via Pull Request com build limpo (`npm run build` / `mix compile --warnings-as-errors`).
- [ ] Testes automatizados escritos e passando (`npm test` / `mix test`).
- [ ] Migrations reversíveis (`up`/`down`) e sem perda de precisão monetária (`bigint` centavos).
- [ ] Todos os critérios de aceite validados.

---

## Épico 1 — Fundação do Monorepo, Banco de Dados & Autenticação

### `FV-001` — Estrutura Monorepo Políglota e Infraestrutura Local
- **Prioridade:** `P0` | **Tamanho:** `S` | **Status:** `Concluído`
- **História:** Como desenvolvedor, quero um monorepo unificado (`apps/web`, `apps/api`, `infra/`, `docs/`) com comandos padronizados na raiz, para desenvolver e testar frontend, backend Elixir e PostgreSQL sem atrito.
- **Critérios de Aceite:**
  - [x] **Dado** o repositório clonado, **quando** rodar `make db-up`, **então** o PostgreSQL 16 sobe saudável na porta `5432`.
  - [x] **Dado** a raiz do projeto, **quando** rodar `npm test` e `npm run build`, **então** o workspace `@finvista/web` executa testes e compila sem erros.
  - [x] `.gitignore` ignora artefatos de Node (`node_modules`, `dist`) e Elixir (`_build`, `deps`).

### `FV-002` — Modelagem Relacional Fintech em Elixir/Ecto
- **Prioridade:** `P0` | **Tamanho:** `M` | **Status:** `Concluído`
- **História:** Como arquiteto de dados, quero todas as tabelas financeiras modeladas em PostgreSQL via Ecto Migrations com precisão em centavos e constraints de integridade, para impedir corrupção de saldos e faturas.
- **Critérios de Aceite:**
  - [x] Todas as tabelas utilizam `UUID` (`binary_id`) e timestamps UTC.
  - [x] Todos os valores monetários são `bigint` em centavos (`*_cents`) e taxas em *basis points* (`*_bps`).
  - [x] Existem `CHECK` constraints garantindo `amount_cents > 0`, `closing_day` e `due_day` entre `1` e `28`.
  - [x] Índice único parcial `(user_id, external_id)` impede duplicidade em importações CSV/Open Finance.

### `FV-003` — Autenticação de Usuários e Isolamento Multi-Tenant na API Elixir
- **Prioridade:** `P0` | **Tamanho:** `M` | **Status:** `A Fazer`
- **História:** Como usuário, quero criar conta e fazer login com e-mail e senha de forma segura, para que apenas eu tenha acesso aos meus dados financeiros.
- **Critérios de Aceite:**
  - [ ] **Dado** um e-mail válido e senha ≥ 8 caracteres, **quando** chamar `POST /api/v1/auth/register`, **então** o usuário é criado com hash de senha seguro (`Argon2` ou `Bcrypt`) e retorna token JWT/sessão.
  - [ ] **Dado** credenciais inválidas em `POST /api/v1/auth/login`, **então** a API retorna `401 Unauthorized` sem vazar se o e-mail existe.
  - [ ] **Dado** um usuário autenticado A, **quando** tentar acessar/editar um recurso pertencente ao usuário B, **então** a API retorna `404 Not Found` (isolamento estrito por `user_id` em todas as queries Ecto).

---

## Épico 2 — Contas, Patrimônio & Cartões de Crédito (Padrão BR)

### `FV-004` — Gestão de Contas Bancárias, Investimentos e Passivos
- **Prioridade:** `P0` | **Tamanho:** `M` | **Status:** `Frontend Concluído / API Pendente`
- **História:** Como usuário, quero cadastrar minhas contas correntes, reservas, investimentos e dívidas, para visualizar meu Patrimônio Líquido e caixa disponível em tempo real.
- **Critérios de Aceite:**
  - [ ] **Dado** o cadastro de contas de tipos `checking`, `savings`, `investment`, `cash` e `debt`, **quando** calcular o patrimônio líquido, **então** `net_worth = ativos - passivos`.
  - [ ] Apenas contas marcadas com `include_in_liquidity = true` compõem o saldo líquido de curto prazo.
  - [ ] Permitir ajuste manual de saldo (reconciliação) e arquivamento lógico (`archived_at`) sem apagar histórico de transações.
  - [ ] Endpoints REST: `GET/POST /api/v1/accounts`, `PATCH/DELETE /api/v1/accounts/:id`.

### `FV-005` — Cartões de Crédito com Fechamento, Vencimento e Faturas Futuras
- **Prioridade:** `P0` | **Tamanho:** `M` | **Status:** `Frontend Concluído / API Pendente`
- **História:** Como usuário brasileiro, quero cadastrar cartões com dia de fechamento e vencimento, para saber exatamente em qual fatura cada compra cai e quanto limite ainda está livre.
- **Critérios de Aceite:**
  - [ ] **Dado** um cartão com fechamento dia `24` e vencimento dia `1`, **quando** uma compra ocorrer dia `10/05`, **então** `billing_month = "2026-06"`; **quando** ocorrer dia `24/05`, **então** `billing_month = "2026-07"`.
  - [ ] O limite comprometido soma todas as parcelas das faturas atual e futuras (`billing_month >= mês atual`).
  - [ ] A tela exibe o total projetado das próximas 4 faturas do cartão.

### `FV-006` — Compras Parceladas Automáticas (`installment_groups`)
- **Prioridade:** `P0` | **Tamanho:** `M` | **Status:** `Frontend Concluído / API Pendente`
- **História:** Como usuário, quero lançar uma compra parcelada em `N` vezes uma única vez, para que o sistema distribua automaticamente as parcelas nas faturas futuras e reflita isso nas projeções.
- **Critérios de Aceite:**
  - [ ] **Dado** uma compra de `R$ 1.000,00` em `3x`, **quando** salva via `Ecto.Multi`, **então** cria 1 `installment_group` e 3 `transactions` atômicas (ajustando eventual resto de centavos na primeira parcela para que a soma seja exata: `33334 + 33333 + 33333 = 100000`).
  - [ ] Ao excluir um parcelamento com a flag `delete_group=true`, todas as parcelas do grupo são removidas em transação única.

---

## Épico 3 — Livro-Razão, Entrada Rápida & Importação

### `FV-007` — CRUD de Transações com Atualização Atômica de Saldo
- **Prioridade:** `P0` | **Tamanho:** `M` | **Status:** `Frontend Concluído / API Pendente`
- **História:** Como usuário, quero registrar receitas, despesas e transferências com status efetivado ou pendente, para manter meu extrato e saldos sempre sincronizados.
- **Critérios de Aceite:**
  - [ ] **Dado** uma transação em conta bancária com status `cleared`, **quando** inserida na API via `Ecto.Multi`, **então** o `balance_cents` da conta é atualizado atomicamente na mesma transação SQL.
  - [ ] **Dado** uma transação `pending`, **então** ela não altera o saldo atual da conta até ser marcada como `cleared`, mas aparece nas projeções futuras.
  - [ ] Filtros funcionais por período, conta/cartão, categoria, tipo, status e busca textual.

### `FV-008` — Lançamento Rápido em Linguagem Natural (PT-BR)
- **Prioridade:** `P1` | **Tamanho:** `S` | **Status:** `Concluído`
- **História:** Como usuário, quero digitar gastos de forma natural (ex.: `"Notebook 3600 12x cartão"`), para registrar movimentações em menos de 5 segundos sem preencher formulários longos.
- **Critérios de Aceite:**
  - [x] Extrai corretamente valor em formato brasileiro (`1.250,50`, `185,50`, `3600`), número de parcelas (`2x`..`48x`), tipo (receita/despesa), categoria e conta/cartão.
  - [x] Exibe pré-visualização em tempo real antes da confirmação.
  - [x] Acessível de qualquer tela via botão superior ou atalho de teclado `⌘K` / `Ctrl+K`.

### `FV-009` — Importação Idempotente de Extratos CSV / OFX
- **Prioridade:** `P1` | **Tamanho:** `M` | **Status:** `CSV Básico no Frontend / API Pendente`
- **História:** Como usuário, quero importar arquivos CSV ou OFX do meu banco sem duplicar lançamentos já existentes, para economizar tempo na conciliação mensal.
- **Critérios de Aceite:**
  - [ ] **Dado** um arquivo CSV enviado duas vezes, **quando** processado pela API, **então** cada linha gera um `external_id` determinístico (hash de conta + data + valor + descrição) e duplicatas são ignoradas (`on_conflict: :nothing`).
  - [ ] Retorna resumo claro: quantidade importada, duplicatas ignoradas e linhas com erro.

---

## Épico 4 — Orçamentos (50/30/20), Recorrências & Metas

### `FV-010` — Orçamentos por Categoria e Diagnóstico 50/30/20
- **Prioridade:** `P1` | **Tamanho:** `M` | **Status:** `Frontend Concluído / API Pendente`
- **História:** Como usuário, quero definir tetos mensais por categoria e acompanhar a distribuição 50/30/20 da minha renda, para identificar desvios antes de estourar o mês.
- **Critérios de Aceite:**
  - [ ] Exibe gasto realizado vs. teto por categoria com alertas visuais suaves ao atingir `80%` (atenção) e `>100%` (acima do teto).
  - [ ] Agrupa automaticamente categorias por `bucket` (`essential`, `lifestyle`, `savings`) em relação à receita do mês.

### `FV-011` — Motor de Regras Recorrentes (Contas Fixas e Salários)
- **Prioridade:** `P0` | **Tamanho:** `M` | **Status:** `Frontend Concluído / API Pendente`
- **História:** Como usuário, quero cadastrar minhas entradas e contas fixas recorrentes (semanal, quinzenal, mensal, anual), para alimentar automaticamente o calendário e as projeções futuras.
- **Critérios de Aceite:**
  - [ ] Permite ativar/pausar uma regra (`active`) sem perder o histórico.
  - [ ] Respeita `start_date`, `end_date` e ajusta dias `29..31` para o último dia válido de meses curtos.
  - [ ] Suporta vinculação tanto a conta bancária quanto a cartão de crédito.

### `FV-012` — Metas Financeiras com Cálculo de Prazo
- **Prioridade:** `P1` | **Tamanho:** `S` | **Status:** `Frontend Concluído / API Pendente`
- **História:** Como usuário, quero acompanhar metas (reserva de emergência, viagem, independência financeira) com aporte mensal previsto, para saber quantos meses faltam para atingi-las.
- **Critérios de Aceite:**
  - [ ] Calcula percentual concluído e meses restantes com base no `monthly_contribution_cents`.
  - [ ] Permite vincular opcionalmente a uma conta de reserva/investimento (`linked_account_id`).

---

## Épico 5 — Motor de Projeções & Simulador "E se?" (What-If)

### `FV-013` — Projeção Diária de Curto Prazo (30 / 60 / 90 dias) com Rastreabilidade
- **Prioridade:** `P0` | **Tamanho:** `L` | **Status:** `Frontend Concluído / API Elixir Pendente`
- **História:** Como usuário, quero ver meu saldo projetado dia a dia nos próximos 30, 60 ou 90 dias e inspecionar os eventos de cada data, para evitar ficar no vermelho.
- **Critérios de Aceite:**
  - [ ] Parte do saldo líquido real em $T_0$ sem mutar registros históricos.
  - [ ] Sobrepõe: transações pendentes + regras recorrentes + vencimento de faturas de cartão + média móvel diária de gastos variáveis (últimos 60 dias).
  - [ ] Destaca a data e o valor do menor saldo projetado e exibe alerta caso fique abaixo de `safety_threshold_cents`.
  - [ ] Lista os eventos exatos que causaram variação em cada data (rastreabilidade).

### `FV-014` — Projeção Patrimonial de Longo Prazo (12 a 60 meses)
- **Prioridade:** `P1` | **Tamanho:** `M` | **Status:** `Frontend Concluído / API Elixir Pendente`
- **História:** Como usuário, quero projetar minha evolução patrimonial em 1 a 5 anos considerando juros compostos e inflação, para planejar minha independência financeira.
- **Critérios de Aceite:**
  - [ ] Aplica taxa de rendimento composta mensal equivalente à taxa anual informada (`(1 + r)^(1/12) - 1`).
  - [ ] Corrige despesas projetadas pela inflação anual configurada e considera faturas futuras já parceladas.

### `FV-015` — Simulador de Cenários "E se?" (What-If) Persistido
- **Prioridade:** `P1` | **Tamanho:** `M` | **Status:** `Frontend Concluído / Persistência API Pendente`
- **História:** Como usuário, quero simular e salvar cenários hipotéticos (aumento de renda, corte de gastos, compra grande, 3 meses sem salário), para tomar decisões financeiras com segurança.
- **Critérios de Aceite:**
  - [ ] Exibe lado a lado **Cenário Base vs. Cenário Simulado** e o delta exato no final do horizonte.
  - [ ] Permite salvar, listar e excluir cenários na tabela `projection_scenarios` via API Elixir.
  - [ ] Nunca altera dados reais de contas ou transações durante a simulação.

### `FV-016` — Snapshots Históricos de Patrimônio (`balance_snapshots`)
- **Prioridade:** `P2` | **Tamanho:** `M` | **Status:** `Schema Concluído / Job Pendente`
- **História:** Como usuário, quero ver a evolução histórica real do meu patrimônio nos últimos meses, para comparar meu progresso real com o projetado.
- **Critérios de Aceite:**
  - [ ] Job agendado em Elixir (Oban ou GenServer) grava diariamente 1 snapshot por usuário em `balance_snapshots`.
  - [ ] Respeita unicidade `(user_id, snapshot_date)` (upsert idempotente).

---

## Épico 6 — Integração Full-Stack, Qualidade & Produção

### `FV-017` — API REST em Elixir (Phoenix/Plug) + Contrato JSON Padronizado
- **Prioridade:** `P0` | **Tamanho:** `L` | **Status:** `A Fazer`
- **História:** Como desenvolvedor frontend, quero consumir uma API REST documentada em Elixir com CORS configurado e respostas JSON consistentes, para substituir o `localStorage` pela persistência real em PostgreSQL.
- **Critérios de Aceite:**
  - [ ] Endpoints versionados sob `/api/v1/*` com respostas padronizadas (`{ "data": ... }` e `{ "errors": ... }`).
  - [ ] Testes de integração em ExUnit cobrindo sucesso, validação (`422`) e autorização (`401`/`404`).

### `FV-018` — Integração do Frontend React com API Elixir (Client + Estado)
- **Prioridade:** `P0` | **Tamanho:** `M` | **Status:** `A Fazer`
- **História:** Como usuário, quero que minhas ações no app web sejam sincronizadas em tempo real com o servidor Elixir, mantendo feedback visual suave de carregamento e erro.
- **Critérios de Aceite:**
  - [ ] Substituição limpa da camada de persistência em `FinanceContext` por chamadas HTTP tipadas.
  - [ ] Tratamento de estados de loading, erro de rede e reconexão sem perder dados digitados.

### `FV-019` — Pipeline CI/CD (GitHub Actions)
- **Prioridade:** `P1` | **Tamanho:** `S` | **Status:** `A Fazer`
- **História:** Como mantenedor do repositório, quero validação automática em todo Pull Request para frontend e backend, para impedir regressões na branch `main`.
- **Critérios de Aceite:**
  - [ ] Workflow executa `npm test` + `npm run build` em `apps/web`.
  - [ ] Workflow executa `mix format --check-formatted`, `mix compile --warnings-as-errors` e `mix test` com service PostgreSQL em `apps/api`.

### `FV-020` — Sistema de Logging Estruturado & Rastreamento de Erros (Observabilidade)
- **Prioridade:** `P1` | **Tamanho:** `M` | **Status:** `A Fazer`
- **História:** Como mantenedor da aplicação, quero um sistema centralizado de logging estruturado no backend e captura de erros no frontend com correlação por `request_id`, para diagnosticar rapidamente erros como `404` (*Recurso não encontrado*), `422` e falhas inesperadas `5xx`.
- **Critérios de Aceite:**
  - [ ] **Backend Elixir:** Plug de `request_id` (header `X-Request-Id`) + logs estruturados em JSON contendo método, rota, status HTTP, latência, `user_id`, código/motivo do erro e parâmetros sanitizados (sem senhas, tokens ou dados criptografados).
  - [ ] **Erros de Domínio (`404`/`422`/`500`):** logar explicitamente qual recurso ou FK falhou (ex.: `category_id`, `account_id`, `credit_card_id`) em nível `warning`/`error` antes de retornar a resposta amigável ao cliente.
  - [ ] **Frontend React:** Error Boundary global + interceptador centralizado em `api.ts` registrando falhas HTTP com `request_id`, rota da tela e contexto da ação (com suporte opcional a envio para serviço externo ou endpoint de telemetria).
  - [ ] **Redação de Dados Sensíveis (LGPD):** garantir filtragem automática de campos sensíveis (`password`, `token`, `cookie`, valores/notas cifradas) nos logs.

### `FV-021` — Sistema de Notificações & Alertas Financeiros
- **Prioridade:** `P1` | **Tamanho:** `L` | **Status:** `A Fazer`
- **História:** Como usuário, quero receber notificações proativas sobre vencimentos de contas recorrentes, fechamento/vencimento de faturas, estouro de orçamento e risco de liquidez, para nunca perder prazos ou ser surpreendido no caixa.
- **Critérios de Aceite:**
  - [ ] **Persistência & API (`notifications`):** tabela de notificações por usuário (`type`, `severity`, `title`, `body`, `read_at`, `metadata`, `dedup_key`) com endpoints `GET /api/v1/notifications`, `PATCH /api/v1/notifications/:id/read` e `POST /api/v1/notifications/read_all`.
  - [ ] **Gatilhos Financeiros Automáticos:**
    - Recorrências e lançamentos pendentes vencendo em `D-3`, `D-1` e `D-0`.
    - Fechamento e vencimento de fatura de cartão de crédito.
    - Categoria atingindo `≥ 80%` (alerta) ou `> 100%` (estouro) do teto mensal.
    - Projeção de saldo caindo abaixo da reserva mínima (`safety_threshold_cents`).
  - [ ] **Central In-App (`Topbar`):** ícone discreto de notificações com contador de não lidas, painel suspenso seguindo o Design System (*Calm Paper*) e ação de marcar como lida / ir direto ao item.
  - [ ] **Preferências & Canais Futuros:** configuração por usuário para silenciar tipos de alerta e arquitetura preparada para envio externo (e-mail / Web Push / Telegram).

### `FV-022` — Aprimoramento da Importação de Extratos (Pré-visualização, Origem Bancária, Filtros e Validação)
- **Prioridade:** `P1` | **Tamanho:** `M` | **Status:** `A Fazer`
- **História:** Como usuário, quero selecionar o banco de origem, filtrar por período, validar datas e valores e pré-visualizar exatamente como os lançamentos ficarão antes de confirmar a importação, para evitar erros, duplicatas ou sujeira no extrato.
- **Critérios de Aceite:**
  - [ ] **Seleção de Origem (Banco & Destino — Conta ou Cartão):** permitir selecionar a instituição/layout de origem (ex.: Nubank, Itaú, Inter, Bradesco, Santander, C6, CSV genérico / OFX) e escolher o destino entre **conta bancária** (`account_id`) **ou cartão de crédito** (`credit_card_id`, com cálculo/seleção do `billing_month` da fatura), aplicando o mapeamento de colunas e convenção de sinais correspondente.
  - [ ] **Backend Elixir (`CSVImporter`):** estender `POST /api/v1/transactions/import` para aceitar `credit_card_id` (além de `account_id`), atribuindo `billing_month` automaticamente (ou via parâmetro) sem alterar o saldo da conta bancária na importação de fatura.
  - [ ] **Pré-visualização Interativa:** exibir tabela de pré-visualização antes de salvar, mostrando data, descrição, valor, tipo (receita/despesa), categoria sugerida e status de cada linha, permitindo incluir/excluir linhas individualmente e ver o resumo total (quantidade, entradas, saídas e impacto no saldo).
  - [ ] **Filtro por Período (Datas):** permitir definir data inicial e data final na tela de importação para filtrar apenas os lançamentos desejados antes de confirmar.
  - [ ] **Validação de Datas e Valores:** validar rigorosamente cada linha quanto a:
    - Datas válidas (formatos `DD/MM/AAAA`, `AAAA-MM-DD`, etc.), destacando linhas com data ausente ou inválida.
    - Valores numéricos válidos (suporte a formato brasileiro `1.250,50` e internacional `1250.50`, sinal de entrada/saída, bloqueio de valores zerados ou `NaN`).
  - [ ] **Identificação de Receita vs. Despesa:** suportar diferentes convenções por banco/origem (sinal `+/-`, coluna explícita `Tipo`/`D`/`C`/`Débito`/`Crédito`, e faturas de cartão onde compras vêm positivas), com opção de **inverter sinais** em lote e **alternar individualmente** entre `Despesa` e `Receita` na pré-visualização antes de importar.
  - [ ] **Feedback Claro de Erros & Duplicatas:** exibir resumo antes da confirmação com total de linhas válidas, linhas com erro (com motivo por linha) e possíveis duplicatas já existentes no extrato, impedindo a importação de registros inválidos.

---

## Roadmap Sugerido por Sprints

| Sprint | Foco Principal | Histórias |
| :--- | :--- | :--- |
| **Sprint 1** | API Elixir Base + Auth + Contas/Cartões | `FV-003`, `FV-004`, `FV-005`, `FV-006` |
| **Sprint 2** | Transações Atômicas + Recorrências + Orçamentos | `FV-007`, `FV-010`, `FV-011`, `FV-012` |
| **Sprint 3** | Motor de Projeções em Elixir + Integração Web | `FV-013`, `FV-014`, `FV-015`, `FV-017`, `FV-018` |
| **Sprint 4** | Importação CSV/OFX + Snapshots + Observabilidade + Notificações | `FV-009`, `FV-016`, `FV-019`, `FV-020`, `FV-021`, `FV-022` |
