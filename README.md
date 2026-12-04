# Lianance — Monorepo (Controle Financeiro Pessoal & Projeções)

Monorepo políglota reunindo o frontend web (**React + TypeScript + Tailwind CSS**) e o backend + modelagem de dados (**Elixir + Ecto + PostgreSQL 16**).

## Estrutura do Monorepo

```text
personal_finance/
├── apps/
│   ├── web/                 # Frontend React + Vite + Tailwind CSS + Recharts
│   └── api/                 # Backend Elixir + Ecto + PostgreSQL (migrations, schemas, seeds)
├── infra/
│   └── docker-compose.yml   # PostgreSQL 16 para ambiente local
├── docs/
│   ├── RESEARCH_AND_ARCHITECTURE.md
│   └── DATABASE_DESIGN.md
├── Makefile                 # Orquestração unificada (web, api, db)
└── package.json             # NPM Workspaces (apps/web)
```

## Comandos Rápidos (a partir da raiz)

### Frontend (`apps/web`)
```bash
npm run dev       # ou: make dev
npm test          # ou: make test
npm run build     # ou: make web-build
```

### Banco de Dados & Backend Elixir (`apps/api`)
```bash
make db-up        # Sobe o PostgreSQL 16 via Docker
make api-setup    # mix deps.get + ecto.create + ecto.migrate + seeds
make api-migrate  # Executa novas migrations
```

## Documentação
- Roadmap Contínuo (Continuum): [`docs/ROADMAP.md`](docs/ROADMAP.md)
- Product Backlog & Critérios de Aceite: [`docs/BACKLOG.md`](docs/BACKLOG.md)
- Design System & Identidade Visual: [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md)
- Pesquisa de mercado e arquitetura do produto: [`docs/RESEARCH_AND_ARCHITECTURE.md`](docs/RESEARCH_AND_ARCHITECTURE.md)
- Modelagem de banco de dados (ERD, índices e constraints): [`docs/DATABASE_DESIGN.md`](docs/DATABASE_DESIGN.md)
