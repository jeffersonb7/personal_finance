# FinVista — Levantamento de Requisitos, Pesquisa de Mercado e Arquitetura

## 1. Síntese da Pesquisa de Mercado

A concepção do **FinVista** combina os melhores padrões de UX, modelagem financeira e engenharia identificados nos principais aplicativos globais e brasileiros:

| Referência | Padrão Incorporado no FinVista |
| :--- | :--- |
| **Monarch Money** | Dashboard modular baseado em cards de alto nível (Patrimônio Líquido, Fluxo de Caixa, Livre para Gastar / *Safe-to-Spend*) com divulgação progressiva. |
| **Copilot Money** | Estética limpa e moderna, tipografia orientada a números (`tabular-nums`), ícones e cores por categoria para escaneabilidade instantânea e foco em fluxo de caixa recorrente vs. variável. |
| **YNAB** | Disciplina proativa com envelopes/orçamentos por categoria, indicador de **Autonomia Financeira (Runway / Dias de Reserva)** e acompanhamento claro de metas. |
| **PocketSmith** | **Motor de Projeções Multi-Horizonte** (curto prazo diário 30/90 dias + longo prazo mensal 1–5 anos) e **Simulador de Cenários "E se?" (What-If)** com impacto imediato na curva de saldo e patrimônio. |
| **Organizze & Mobills (Brasil)** | Gestão nativa de **Cartões de Crédito com fechamento, vencimento, limite comprometido e compras parceladas** distribuídas automaticamente nas faturas futuras. |
| **Nova Geração (Entrada Rápida)** | **Lançamento Rápido Inteligente** (estilo barra de comando / linguagem natural, ex.: `"Mercado 185,50 nubank"` ou `"Notebook 3600 12x cartão"`) para eliminar o atrito de formulários longos. |

---

## 2. Requisitos Funcionais

### 2.1. Controle Financeiro Diário
- **Contas e Patrimônio**: Conta Corrente, Dinheiro, Poupança/Reserva, Investimentos e Passivos/Empréstimos.
- **Cartões de Crédito (Padrão BR)**:
  - Limite total, limite utilizado e limite disponível.
  - Dia de fechamento e dia de vencimento da fatura.
  - **Parcelamento automático**: ao registrar uma compra em `N` parcelas, o sistema aloca cada parcela no mês/fatura correspondente e reflete o impacto nas projeções futuras.
- **Transações (Lançamentos)**:
  - Receitas, Despesas e Transferências entre contas.
  - Status (`efetivada` vs. `pendente`).
  - Filtros por período, conta/cartão, categoria, tipo, busca textual e status.
  - **Lançamento Rápido (Quick Add)**: parser inteligente de texto natural + formulário completo.
  - Importação de CSV e Exportação/Backup em JSON.

### 2.2. Planejamento e Controle
- **Orçamentos Mensais**: Limites por categoria com barras de progresso, alertas visuais (80% atenção, >100% estourado) e resumo da regra 50/30/20 (Essenciais / Desejos / Poupança & Investimentos).
- **Recorrências (Regras Fixas)**: Salários, aluguel, assinaturas, contas fixas com periodicidade (semanal, quinzenal, mensal, anual) que alimentam o motor de projeções.
- **Metas Financeiras**: Reserva de emergência, viagem, imóvel, aposentadoria — com cálculo de aporte mensal sugerido e data estimada de conclusão.

### 2.3. Motor de Projeções e Simulador "E se?"
- **Separação Estrita entre Realizado e Projetado**: O livro-razão histórico (`transactions`) nunca é corrompido por eventos projetados.
- **Projeção de Curto Prazo (30, 60 e 90 dias — diária)**:
  - Parte do saldo líquido atual ($T_0$).
  - Sobrepõe transações pendentes, regras recorrentes, faturas futuras de cartão (incluindo parcelas já assumidas) e média móvel de gastos variáveis.
  - **Alertas de Liquidez**: destaca o menor saldo projetado e avisa se houver risco de saldo negativo ou queda abaixo da reserva mínima.
  - **Rastreabilidade**: permite inspecionar exatamente quais eventos causam picos ou quedas em cada data.
- **Projeção de Longo Prazo (12, 24, 36 e 60 meses — mensal)**:
  - Simula evolução de **Saldo Líquido**, **Investimentos (com taxa de rendimento real/nominal composta)** e **Patrimônio Líquido Total**.
- **Simulador de Cenários (What-If)**:
  - Permite ativar/combinar cenários hipotéticos sem alterar os dados reais:
    - Aumento ou redução de renda (% ou valor fixo).
    - Corte de despesas variáveis (%).
    - Despesa extraordinária / grande compra (à vista ou parcelada).
    - Aporte extra em investimentos e variação da taxa de rendimento anual (% a.a.).
    - Cenário de estresse (ex.: perda temporária de renda por N meses — cálculo de *runway*).
  - Compara visualmente **Cenário Base vs. Cenário Simulado** em gráfico interativo.

---

## 3. Arquitetura Técnica

### 3.1. Stack Escolhida
- **Frontend**: React 19 + TypeScript + Vite
- **Estilização**: Tailwind CSS v4 (design system escuro/claro limpo com foco em legibilidade financeira)
- **Visualização de Dados**: Recharts (gráficos responsivos de área, barras compostas, rosca e comparação de cenários)
- **Ícones**: Lucide React
- **Persistência**: Arquitetura *Local-First* com `localStorage` + camada de repositório desacoplada (pronta para futura sincronização com API REST / Open Finance), suporte a backup/restauração JSON e importação CSV.
- **Testes**: Vitest para validar a precisão matemática do motor de projeções, cálculo de parcelas e parser de lançamento rápido.

### 3.2. Estrutura de Diretórios
```text
src/
├── types/              # Contratos TypeScript (Contas, Cartões, Transações, Recorrências, Cenários)
├── data/               # Categorias padrão e massa de dados realista brasileira (seed)
├── engine/
│   ├── projections.ts  # Motor determinístico + probabilístico (curto e longo prazo + What-If)
│   ├── quickParser.ts  # Parser de entrada rápida em linguagem natural (PT-BR)
│   ├── formatters.ts   # Formatação BRL, datas, porcentagens e cálculos auxiliares
│   └── __tests__/      # Testes unitários do motor financeiro
├── store/
│   └── FinanceContext.tsx  # Estado global, CRUD, persistência local e import/export
├── components/
│   ├── layout/         # Sidebar, Topbar, QuickAddModal
│   ├── dashboard/      # KPIs, Safe-to-Spend, Fluxo de Caixa, Alertas de Liquidez
│   ├── transactions/   # Tabela filtrável, cadastro completo, importação CSV
│   ├── accounts/       # Contas bancárias, investimentos e Cartões de Crédito (faturas/parcelas)
│   ├── budgets/        # Orçamentos por categoria, 50/30/20, Recorrências e Metas
│   └── projections/    # Gráficos Curto/Longo Prazo + Simulador What-If interativo
└── App.tsx
```
