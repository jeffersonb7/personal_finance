.PHONY: help dev web-dev web-build web-test db-up db-down api-setup api-migrate api-reset test

help:
	@echo "Lianance Monorepo — Comandos disponíveis:"
	@echo "  make dev          Inicia o frontend (apps/web)"
	@echo "  make db-up        Sobe o PostgreSQL 16 (infra/docker-compose.yml)"
	@echo "  make db-down      Para os containers de infraestrutura"
	@echo "  make api-setup    Instala deps Elixir, cria banco, roda migrations e seeds"
	@echo "  make api-migrate  Executa migrations Ecto em apps/api"
	@echo "  make test         Executa testes do frontend"
	@echo "  make web-build    Compila o frontend para produção"

dev: web-dev

web-dev:
	npm -w @lianance/web run dev

web-build:
	npm -w @lianance/web run build

web-test:
	npm -w @lianance/web run test

db-up:
	docker compose -f infra/docker-compose.yml up -d

db-down:
	docker compose -f infra/docker-compose.yml down

api-setup:
	cd apps/api && mix setup

api-dev:
	cd apps/api && mix run --no-halt

api-test:
	cd apps/api && mix test

api-migrate:
	cd apps/api && mix ecto.migrate

api-reset:
	cd apps/api && mix ecto.reset

test: web-test api-test
