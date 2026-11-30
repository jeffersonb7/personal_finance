defmodule FinVista.Repo.Migrations.EnableExtensionsAndCreateUsers do
  use Ecto.Migration

  def up do
    execute "CREATE EXTENSION IF NOT EXISTS citext"

    create table(:users, primary_key: false) do
      add :id, :binary_id, primary_key: true
      add :email, :citext, null: false
      add :name, :string, null: false
      add :password_hash, :string
      add :currency, :string, size: 3, null: false, default: "BRL"
      add :safety_threshold_cents, :bigint, null: false, default: 500_000
      add :timezone, :string, null: false, default: "America/Sao_Paulo"

      timestamps(type: :utc_datetime)
    end

    create unique_index(:users, [:email])
    create constraint(:users, :safety_threshold_non_negative, check: "safety_threshold_cents >= 0")
  end

  def down do
    drop table(:users)
    execute "DROP EXTENSION IF EXISTS citext"
  end
end
