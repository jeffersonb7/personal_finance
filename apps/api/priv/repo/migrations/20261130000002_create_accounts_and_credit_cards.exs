defmodule FinVista.Repo.Migrations.CreateAccountsAndCreditCards do
  use Ecto.Migration

  def change do
    create table(:accounts, primary_key: false) do
      add :id, :binary_id, primary_key: true
      add :user_id, references(:users, type: :binary_id, on_delete: :delete_all), null: false
      add :name, :string, null: false
      add :institution, :string, null: false
      add :type, :string, null: false
      add :balance_cents, :bigint, null: false, default: 0
      add :annual_yield_bps, :integer, default: 0
      add :include_in_liquidity, :boolean, null: false, default: true
      add :color, :string, null: false, default: "#475569"
      add :archived_at, :utc_datetime

      timestamps(type: :utc_datetime)
    end

    create index(:accounts, [:user_id])
    create index(:accounts, [:user_id, :type])

    create constraint(:accounts, :valid_account_type,
             check: "type IN ('checking', 'savings', 'investment', 'cash', 'debt')"
           )

    create table(:credit_cards, primary_key: false) do
      add :id, :binary_id, primary_key: true
      add :user_id, references(:users, type: :binary_id, on_delete: :delete_all), null: false

      add :default_payment_account_id,
          references(:accounts, type: :binary_id, on_delete: :nilify_all)

      add :name, :string, null: false
      add :institution, :string, null: false
      add :brand, :string, null: false, default: "Mastercard"
      add :limit_cents, :bigint, null: false
      add :closing_day, :smallint, null: false
      add :due_day, :smallint, null: false
      add :color, :string, null: false, default: "#2B5F8A"
      add :archived_at, :utc_datetime

      timestamps(type: :utc_datetime)
    end

    create index(:credit_cards, [:user_id])
    create constraint(:credit_cards, :limit_positive, check: "limit_cents > 0")

    create constraint(:credit_cards, :valid_closing_and_due_days,
             check: "closing_day BETWEEN 1 AND 28 AND due_day BETWEEN 1 AND 28"
           )
  end
end
