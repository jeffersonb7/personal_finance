# FinVista — Design System & Arquitetura do Sistema

Documento oficial da identidade visual (**Calm Paper / Editorial Suave**), tokens de interface, padrões de interação e arquitetura técnica do monorepo **FinVista**.

---

## 1. Princípios de Design

1. **Calma Editorial (Zero Neon):** Cores neutras quentes (`#F8F8F6` / `#FFFFFF`) com bordas sutis de `1px` (`#EAEAE6`) reduzem fadiga visual no acompanhamento financeiro diário.
2. **Cor como Semântica, Nunca Decoração:** Verde sálvia (`#1F6E52`), terracota (`#B4433B`), ocre (`#9A671A`) e azul petróleo (`#2B5F8A`) comunicam apenas significado financeiro ou estado do sistema.
3. **Hierarquia "Estou Bem?" (*Verdict Row*):** Um único número protagonista no topo (Patrimônio Líquido) apoiado por métricas secundárias alinhadas por divisórias finas — sem grades simétricas de cards pesados.
4. **Tipografia Monetária de Precisão:** Todo valor usa `tabular-nums`, com prefixo `R$` e centavos `,00` suavizados em `#94949C` para leitura instantânea da parte inteira.
5. **Edição Direta (Sem Popups Nativos):** Zero `window.prompt` ou `window.confirm`; edições acontecem inline com foco automático, `Enter` para salvar e `Esc` para cancelar.

---

## 2. Tokens de Cor (Calm Paper Palette)

| Token | Hex | Uso |
| :--- | :--- | :--- |
| `canvas` | `#F8F8F6` | Fundo principal da aplicação |
| `surface` | `#FFFFFF` | Cards, tabelas e modais |
| `surface-subtle` | `#F2F2EE` | Inputs, segmented controls, hovers |
| `border-hairline` | `#EAEAE6` | Divisórias e bordas `1px` |
| `ink-primary` | `#18181B` | Títulos, valores principais |
| `ink-secondary` | `#63636B` | Rótulos, subtítulos |
| `ink-muted` | `#94949C` | Prefixo `R$`, centavos, metadados |
| `action-primary` | `#1F2937` | Botões primários e indicador de aba ativa |
| `semantic-positive` | `#1F6E52` (bg `#EDF6F2`) | Receitas, saldo positivo, status efetivado |
| `semantic-negative` | `#B4433B` (bg `#FDF2F1`) | Passivos, teto estourado, erros de validação |
| `semantic-warning` | `#9A671A` (bg `#FBF6EC`) | Alerta de liquidez, teto ≥ 80% |
| `semantic-projection` | `#2B5F8A` (bg `#EEF4F9`) | Curva de projeção, cenário simulado, foco |

### Paleta Suave de Categorias (Dessaturada)
`#475569` (Ardósia) · `#A37B4E` (Areia) · `#4E6E8A` (Azul acinzentado) · `#A6544E` (Terracota) · `#6E6282` (Ameixa opaca) · `#8F6B7A` (Malva) · `#9E7458` (Cobre suave) · `#3A7268` (Verde petróleo) · `#2D6A54` (Sálvia)

---

## 3. Tipografia & Escala

- **Família:** `Plus Jakarta Sans` (`400`, `500`, `600`, `700`) com `font-variant-numeric: tabular-nums`.
- **Escala do componente `<Money />`:**
  - `hero`: `30px–36px` (`font-semibold`, `tracking-tight`) — Patrimônio Líquido
  - `lg`: `20px` (`font-semibold`) — Métricas de apoio e saldos de contas
  - `md`: `14px` (`font-semibold`) — Linhas de extrato
  - `sm`: `12px` (`font-medium`) — Metadados e projeções compactas

---

## 4. Arquitetura do Sistema (Full-Stack + Segurança)

```mermaid
flowchart LR
    Browser["Browser (React + Vite :5173)"]
    AuthGate["AuthScreen / HttpOnly Cookie"]
    API["Elixir API (Bandit + Plug :4000)"]
    Plugs["SecurityHeaders + CORS + RateLimit + Auth (JWT jti)"]
    Contexts["Contexts: Accounts · Finance · Planning · Projections"]
    Vault["Crypto Vault (AES-256-GCM + PBKDF2-SHA256)"]
    ETS["ETS: RateLimiter & TokenBlacklist"]
    PG[("PostgreSQL 16 (:5433)\nbigint cents · UUID · CHECKs")]

    Browser --> AuthGate
    AuthGate -- "credentials: include (JSON)" --> API
    API --> Plugs
    Plugs --> ETS
    Plugs --> Contexts
    Contexts --> Vault
    Vault --> PG
```

---

## 5. Padrões de UX & Formulários

- **Navegação Superior Minimalista (`Topbar`):** 5 abas principais (`Visão Geral`, `Projeções`, `Extrato`, `Contas & Cartões`, `Planejamento`) + botão `Lançar` (`⌘K` / `Ctrl+K`) + status do usuário autenticado.
- **Erros de Validação:** Traduzidos para PT-BR no backend (`errors.detail` + `errors.fields`) e exibidos inline abaixo de cada input com borda `#B4433B`, limpando ao digitar.
- **Edição Inline:** Edição de teto de orçamento, saldo de conta, progresso de meta e nome de cenário acontece diretamente no card sem modais pesados.
- **Orçamentos Mensais Customizáveis:** O usuário pode navegar entre meses (`‹ Mês/Ano ›`), criar categorias personalizadas vinculadas à regra 50/30/20 (*Essenciais*, *Estilo de vida*, *Poupança & Metas*) e ajustar tetos livremente.
