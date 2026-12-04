# Lianance — Design System & Arquitetura do Sistema

Documento oficial da identidade visual (**Calm Paper / Editorial Suave**), tokens de interface, padrões de interação, acessibilidade e arquitetura técnica do monorepo **Lianance**.

---

## 1. Princípios de Design

1. **Calma Editorial (Zero Neon):** Cores neutras quentes (`#F8F8F6` / `#FFFFFF`) com bordas sutis de `1px` (`#EAEAE6`) reduzem fadiga visual no acompanhamento financeiro diário.
2. **Cor como Semântica, Nunca Decoração:** Verde sálvia (`#1F6E52`), terracota (`#B4433B`), ocre (`#9A671A`) e azul petróleo (`#2B5F8A`) comunicam apenas significado financeiro ou estado do sistema.
3. **Hierarquia "Estou Bem?" (*Verdict Row*):** Um único número protagonista no topo (Patrimônio Líquido) apoiado por métricas secundárias alinhadas por divisórias finas — sem grades simétricas de cards pesados.
4. **Tipografia Monetária de Precisão:** Todo valor usa `tabular-nums`, com prefixo `R$` e centavos `,00` suavizados em `ink-muted` (`#71717A`) para leitura instantânea da parte inteira com contraste WCAG AA.
5. **Edição Direta & Acessibilidade First:** Zero `window.prompt` ou `window.confirm`; edições inline com `Enter`/`Esc`, labels vinculados (`htmlFor`/`id`), estados `aria-invalid` e anel de foco `:focus-visible` consistente.

---

## 2. Identidade da Marca (`<BrandMark />`)

- **Monograma geométrico:** Quadrado arredondado em `action-primary` (`#1F2937`) contendo o traço minimalista de um **"L"** em papel quente (`#F8F8F6`) acompanhado de um ponto de equilíbrio em verde sálvia claro (`#52B792`).
- **Componente único:** [`BrandMark.tsx`](../apps/web/src/components/ui/BrandMark.tsx) com variantes de tamanho `sm` (`Topbar`), `md` (`AuthScreen`, splash de sessão) e `lg`, além do favicon SVG sincronizado em [`index.html`](../apps/web/index.html).
- **Wordmark:** `Lianance` em `Plus Jakarta Sans` `font-semibold tracking-tight` (`ink-primary`).

---

## 3. Tokens de Cor (Calm Paper Palette — WCAG AA)

Definidos como `@theme` em [`apps/web/src/index.css`](../apps/web/src/index.css):

| Token | Hex | Uso |
| :--- | :--- | :--- |
| `canvas` | `#F8F8F6` | Fundo principal da aplicação |
| `surface` | `#FFFFFF` | Cards, tabelas, painel editorial e modais |
| `surface-subtle` | `#F2F2EE` | Segmented controls, badges neutros, hovers secundários |
| `surface-hover` | `#FAF9F6` | Hover suave de linhas de tabela/extrato |
| `hairline` | `#EAEAE6` | Divisórias e bordas padrão `1px` |
| `border-strong` | `#D6D6D0` | Borda de inputs em estado hover / separação reforçada |
| `ink-primary` | `#18181B` | Títulos, valores principais |
| `ink-secondary` | `#5C5C64` | Rótulos, subtítulos e descrições |
| `ink-muted` | `#71717A` | Prefixo `R$`, centavos, metadados (contraste ≥ 4.5:1 em `#FFFFFF` e `#F8F8F6`) |
| `action-primary` | `#1F2937` | Botões primários, marca e indicador de aba ativa |
| `action-primary-hover` | `#111827` | Estado hover de botões primários |
| `positive` | `#1F6E52` (`bg` `#EDF6F2` · `border` `#CBE5D9`) | Receitas, saldo positivo, requisitos atendidos |
| `negative` | `#B4433B` (`bg` `#FDF2F1` · `border` `#EBC7C4`) | Passivos, teto estourado, erros de validação |
| `warning` | `#9A671A` (`bg` `#FBF6EC` · `border` `#E9D8B4`) | Alerta de liquidez, teto ≥ 80%, conta já cadastrada |
| `projection` | `#2B5F8A` (`bg` `#EEF4F9` · `border` `#D3E2EE`) | Curva de projeção, cenário simulado, anel de foco |

### Paleta Suave de Categorias (Dessaturada)
`#475569` (Ardósia) · `#A37B4E` (Areia) · `#4E6E8A` (Azul acinzentado) · `#A6544E` (Terracota) · `#6E6282` (Ameixa opaca) · `#8F6B7A` (Malva) · `#9E7458` (Cobre suave) · `#3A7268` (Verde petróleo) · `#2D6A54` (Sálvia)

---

## 4. Tipografia, Superfícies & Foco

- **Família:** `Plus Jakarta Sans` (`400`, `500`, `600`, `700`) com `font-variant-numeric: tabular-nums`.
- **Escala do componente `<Money />`:**
  - `hero`: `30px–36px` (`font-semibold`, `tracking-tight`) — Patrimônio Líquido
  - `lg`: `20px` (`font-semibold`) — Métricas de apoio e saldos de contas
  - `md`: `14px` (`font-semibold`) — Linhas de extrato
  - `sm`: `12px` (`font-medium`) — Metadados e projeções compactas
- **Elevação & Raio:**
  - `rounded-2xl` (`16px`) para cards principais e modais com `border-hairline` + `shadow-card`.
  - `rounded-xl` (`12px`) para inputs, botões primários, alertas e segmented controls.
  - `rounded-lg` (`8px`) para itens internos de segmented controls e botões compactos.
  - `.bg-paper-grid`: grade pontilhada editorial (`20px`, `hairline`) para painéis institucionais e tela de autenticação.
- **Foco por Teclado:** Todos os elementos interativos (`a`, `button`, `input`, `select`, `textarea`) herdam `:focus-visible` com `outline: 2px solid` baseado em `projection` (`55%`) e `outline-offset: 2px`.

---

## 5. Primitivos de UI & Tela de Autenticação (`AuthScreen`)

- **Primitivos compartilhados (`apps/web/src/components/ui/`):**
  - [`BrandMark.tsx`](../apps/web/src/components/ui/BrandMark.tsx) — Monograma + wordmark Lianance.
  - [`Money.tsx`](../apps/web/src/components/ui/Money.tsx) — Renderização monetária tabular com centavos suavizados.
  - [`InfoTooltip.tsx`](../apps/web/src/components/ui/InfoTooltip.tsx) — Explicações contextuais de métricas e fórmulas.
- **Experiência de Login & Cadastro ([`AuthScreen.tsx`](../apps/web/src/components/layout/AuthScreen.tsx)):**
  - **Desktop (`lg+`):** Layout *Editorial Split-Canvas* — painel esquerdo em `surface` + `.bg-paper-grid` apresentando a proposta de valor, um card ilustrativo de *Verdict Row* com curva de projeção e pilares de segurança; coluna direita focada no formulário de autenticação.
  - **Mobile/Tablet:** Coluna única centrada com `<BrandMark />` no topo e formulário imediatamente acessível.
  - **Usabilidade & Segurança:** Segmented control acessível (`role="tablist"`), alternância de visibilidade de senha (`Mostrar senha` / `Ocultar senha`), indicador ao vivo do requisito mínimo de 8 caracteres no cadastro, validação client-side antes do envio, tratamento contextual de e-mail já cadastrado com atalho direto para `Entrar`, e selo de proteção por cookie `HttpOnly` + `AES-256-GCM`.

---

## 6. Arquitetura do Sistema (Full-Stack + Segurança)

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

## 7. Padrões de UX & Formulários

- **Navegação Superior Minimalista (`Topbar`):** `<BrandMark />` + 5 abas principais (`Visão Geral`, `Projeções`, `Extrato`, `Contas & Cartões`, `Planejamento`) + botão `Lançar` (`⌘K` / `Ctrl+K`) + notificações e status do usuário autenticado.
- **Erros de Validação:** Validados no cliente e traduzidos para PT-BR no backend (`errors.detail` + `errors.fields`), exibidos inline abaixo de cada input com borda `negative` (`#B4433B`), `aria-invalid` e `aria-describedby`, limpando ao digitar.
- **Edição Inline:** Edição de teto de orçamento, saldo de conta, progresso de meta e nome de cenário acontece diretamente no card sem modais pesados.
- **Orçamentos Mensais Customizáveis:** O usuário pode navegar entre meses (`‹ Mês/Ano ›`), criar categorias personalizadas vinculadas à regra 50/30/20 (*Essenciais*, *Estilo de vida*, *Poupança & Metas*) e ajustar tetos livremente.
