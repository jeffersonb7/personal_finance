# Lianance — Roadmap Contínuo (Continuum)

Documento vivo de evolução contínua do **Lianance**, organizado em horizontes progressivos (**Concluído → Agora → Em Seguida → Depois → Horizonte Contínuo**). Diferente de um cronograma rígido por datas, o modelo *Continuum* prioriza entregas incrementais de alto impacto para o usuário, mantendo qualidade, segurança e aderência ao Design System (**Calm Paper**).

```mermaid
flowchart LR
    Done["Concluído\nCore v1.0 & Rebrand"] --> Now["Agora (Now)\nFechamento de Lacunas"]
    Now --> Next["Em Seguida (Next)\nConciliação & Operação"]
    Next --> Later["Depois (Later)\nDesign System & Conta"]
    Later --> Horizon["Horizonte (Continuum)\nAutomação & Escala"]
```

---

## 1. Concluído — Fundação & Core v1.0

Base full-stack funcional e verificada em `apps/web` (React + TypeScript + Tailwind) e `apps/api` (Elixir + Ecto + PostgreSQL 16):

- [x] **Identidade & Rebrand Lianance:** Monorepo, API (`:lianance`), banco (`lianance_dev`), `<BrandMark />`, favicon SVG e documentação unificados.
- [x] **Design System Calm Paper (WCAG AA):** Tokens oficiais em `index.css`, contraste AA em `ink-muted`, `:focus-visible` acessível e nova tela de login/cadastro (*Editorial Split-Canvas*).
- [x] **Segurança & Autenticação:** Cookie `HttpOnly`, JWT HS256 com revogação (`TokenBlacklist`), `RateLimiter`, headers OWASP, senhas `PBKDF2-SHA256` e criptografia em repouso `AES-256-GCM`.
- [x] **Contas, Cartões & Faturas (Padrão BR):** Contas correntes, reservas, investimentos, benefícios e dívidas; cartões com fechamento/vencimento, parcelamentos atômicos (`installment_groups`), pagamento e conciliação de faturas.
- [x] **Livro-Razão & Entrada Rápida:** CRUD atômico de transações, lançamento rápido em linguagem natural PT-BR (`⌘K`/`Ctrl+K`) e importação CSV básica.
- [x] **Planejamento & Recorrências:** Orçamentos mensais por categoria (regra 50/30/20), regras recorrentes com histórico de reajustes (`amount_changes`) e materialização mensal, além de metas financeiras.
- [x] **Motor de Projeções & Simulações:** Projeção diária de curto prazo (30/60/90d), projeção patrimonial de longo prazo, cenários *What-If* e simulador de impacto de compras.
- [x] **Snapshots Backend:** Schema, worker e endpoints `GET /api/v1/snapshots` e `POST /api/v1/snapshots/capture`.

---

## 2. Agora (Now) — Fechamento de Lacunas de Alto Impacto

Itens pequenos e médios que fecham pontas soltas já existentes entre frontend e backend:

| Item | Camada | Descrição |
| :--- | :--- | :--- |
| **Perfil & Preferências do Usuário** | `api` + `web` | Criar `PATCH /api/v1/auth/me` (nome, moeda, fuso, `safety_threshold_cents` e troca de senha) + modal/tela de configurações. Corrige a reserva mínima que hoje não persiste ao recarregar. |
| **Limpeza de Ações no `Topbar`** | `web` | Remover ou conectar callbacks vazios (`onOpenAuth`, `onResetDemo`) em `App.tsx`/`Topbar.tsx` para abrir o novo painel de Perfil/Configurações. |
| **Histórico Real de Patrimônio (`FV-016`)** | `web` | Conectar `GET /api/v1/snapshots` e `POST /api/v1/snapshots/capture` em `api.ts` e exibir curva histórica real vs. projetada no Dashboard/Projeções. |
| **Edição de Cenários Salvos** | `web` | Expor `updateScenario` (`PATCH /api/v1/scenarios/:id`) em `api.ts` e permitir editar cenários já salvos na tela de Projeções. |
| **Alinhamento do `BACKLOG.md`** | `docs` | Atualizar status das histórias já concluídas (`FV-003` a `FV-018`) e migrar identificadores para `LN-XXX`. |

---

## 3. Em Seguida (Next) — Conciliação, Alertas & Operação

Evoluções que tornam o uso diário mais confiável, automatizado e pronto para produção:

| Item | Referência | Descrição |
| :--- | :--- | :--- |
| **Importação Avançada de Extratos** | `FV-022` | Suporte a cartão de crédito (`credit_card_id` + `billing_month`), arquivos **OFX**, presets de bancos BR (Nubank, Itaú, Inter, Bradesco, Santander, C6), filtro de período, inversão de sinal em lote e pré-visualização interativa com detecção de duplicatas. |
| **Notificações Persistidas** | `FV-021` | Tabela `notifications` no PostgreSQL, endpoints `GET/PATCH/POST /api/v1/notifications`, sincronização entre dispositivos e preferências por tipo de alerta. |
| **Observabilidade & Error Boundary** | `FV-020` | Plug `X-Request-Id` + logs estruturados em JSON com redação de dados sensíveis (LGPD) na API Elixir + Error Boundary global no React. |
| **Pipeline CI/CD (GitHub Actions)** | `FV-019` | Workflow automático em PRs executando `npm test`, `npm run build`, `mix format --check-formatted`, `mix compile --warnings-as-errors` e `mix test` com Postgres. |

---

## 4. Depois (Later) — Consistência do Design System & Gestão de Conta

Refinamentos estruturais para escalar a interface com menos duplicação e mais autonomia do usuário:

- **Biblioteca de Primitivos UI (`apps/web/src/components/ui/`):** Padronizar `Button`, `Input`, `Select`, `Modal`, `Badge` e `Toast` sobre os tokens Calm Paper, eliminando classes utilitárias repetidas nas views.
- **Contas & Cartões Arquivados:** Filtro na tela *Contas & Cartões* consumindo `include_archived=true`, com opção de visualizar histórico e restaurar itens arquivados.
- **Recuperação de Senha & Sessões:** Fluxo de *"Esqueci minha senha"* na tela de login, verificação de e-mail e lista de sessões ativas com revogação individual.
- **Tema Escuro Editorial (*Calm Ink*):** Alternativa opcional em tons neutros escuros quentes, mantendo contraste WCAG AA e princípio *zero neon*.

---

## 5. Horizonte Contínuo (Continuum) — Visão de Longo Prazo

Capacidades exploratórias para evolução contínua do produto após a consolidação da V1 em produção:

- **Open Finance Brasil:** Sincronização segura e automática de saldos, extratos e faturas bancárias com reconciliação idempotente via `external_id`.
- **Fechamento Guiado do Mês & Relatórios:** Revisão mensal passo a passo (faturas pagas, desvios do orçamento 50/30/20, taxa de poupança) e exportação em PDF.
- **Multi-Moeda:** Suporte a contas e investimentos em USD/EUR com conversão histórica para consolidação do patrimônio líquido em BRL.
- **Experiência Mobile / PWA:** Instalação como PWA com suporte a lançamento rápido offline e sincronização ao reconectar.

---

## 6. Cadência & Critérios de Promoção (Continuum)

1. **Do *Later* para o *Next*:** O item possui contrato de dados/API definido e critérios de aceite claros no [`BACKLOG.md`](BACKLOG.md).
2. **Do *Next* para o *Now*:** Não há bloqueios técnicos e o impacto direto na rotina do usuário (ou na segurança/estabilidade) justifica prioridade imediata.
3. **Critério de Conclusão:** Testes automatizados passando (`npm test` e `mix test`), compilação limpa (`npm run build` e `mix compile --warnings-as-errors`), zero regressão visual no Design System e documentação atualizada.
