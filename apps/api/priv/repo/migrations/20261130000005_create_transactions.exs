defmodule FinVista.Repo.Migrations.CreateTransactions do
  use Ecto.Migration

  def change do
    create table(:transactions, primary_key: false) do
      add :id, :binary_id, primary_key: true
      add :user_id, references(:users, type: :binary_id, on_delete: :delete_all), null: false

      add :category_id,
          references(:categories, type: :binary_id, on_delete: :restrict),
          null: false

      add :account_id, references(:accounts, type: :binary_id, on_delete: :nilify_all)
      add :to_account_id, references(:accounts, type: :binary_id, on_delete: :nilify_all)
      add :credit_card_id, references(:credit_cards, type: :binary_id, on_delete: :nilify_all)

      add :installment_group_id,
          references(:installment_groups, type: :binary_id, on_delete: :delete_all)

      add :recurring_rule_id,
          references(:recurring_rules, type: :binary_id, on_delete: :nilify_all)

      add :description, :string, null: false
      add :amount_cents, :bigint, null: false
      add :type, :string, null: false
      add :status, :string, null: false, default: "cleared"
      add :occurred_on, :date, null: false
      add :billing_month, :string, size: 7
      add :installment_number, :smallint
      add :external_id, :string
      add :notes, :text
      add :tags, {:array, :string}, null: false, default: []

      timestamps(type: :utc_datetime)
    end

    # Tuned composite indexes for main FinVista queries
    create index(:transactions, [:user_id, :occurred_on])
    create index(:transactions, [:user_id, :credit_card_id, :billing_month])
    create index(:transactions, [:user_id, :category_id, :occurred_on])
    create index(:transactions, [:user_id, :status, :occurred_on])
    create index(:transactions, [:installment_group_id])

    # Idempotency index for CSV / Open Finance imports
    create unique_index(:transactions, [:user_id, :external_id],
             where: "external_id IS NOT NULL",
             name: :transactions_user_external_id_uidx
           )

    create constraint(:transactions, :amount_positive, check: "amount_cents > 0")

    create constraint(:transactions, :valid_transaction_type,
             check: "type IN ('income', 'expense', 'transfer')"
           )

    create constraint(:transactions, :valid_transaction_status,
             check: "status IN ('cleared', 'pending')"
           )

    create constraint(:transactions, :valid_billing_month_format,
             check: "billing_month IS NULL OR billing_month ~ '^[0-9]{4}-[0-9]{2}$'"
           )
  end
end
