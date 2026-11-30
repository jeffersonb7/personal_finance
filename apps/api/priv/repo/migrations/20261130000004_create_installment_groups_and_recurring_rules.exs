defmodule FinVista.Repo.Migrations.CreateInstallmentGroupsAndRecurringRules do
  use Ecto.Migration

  def change do
    create table(:installment_groups, primary_key: false) do
      add :id, :binary_id, primary_key: true
      add :user_id, references(:users, type: :binary_id, on_delete: :delete_all), null: false

      add :credit_card_id,
          references(:credit_cards, type: :binary_id, on_delete: :restrict),
          null: false

      add :description, :string, null: false
      add :total_amount_cents, :bigint, null: false
      add :total_installments, :smallint, null: false
      add :purchase_date, :date, null: false

      timestamps(type: :utc_datetime)
    end

    create index(:installment_groups, [:user_id])
    create index(:installment_groups, [:credit_card_id])

    create constraint(:installment_groups, :valid_installment_totals,
             check: "total_amount_cents > 0 AND total_installments BETWEEN 2 AND 48"
           )

    create table(:recurring_rules, primary_key: false) do
      add :id, :binary_id, primary_key: true
      add :user_id, references(:users, type: :binary_id, on_delete: :delete_all), null: false

      add :category_id,
          references(:categories, type: :binary_id, on_delete: :restrict),
          null: false

      add :account_id, references(:accounts, type: :binary_id, on_delete: :nilify_all)
      add :credit_card_id, references(:credit_cards, type: :binary_id, on_delete: :nilify_all)
      add :description, :string, null: false
      add :amount_cents, :bigint, null: false
      add :type, :string, null: false
      add :frequency, :string, null: false, default: "monthly"
      add :day_of_month, :smallint, null: false
      add :start_date, :date, null: false
      add :end_date, :date
      add :is_fixed, :boolean, null: false, default: true
      add :active, :boolean, null: false, default: true

      timestamps(type: :utc_datetime)
    end

    create index(:recurring_rules, [:user_id, :active])

    create constraint(:recurring_rules, :valid_recurring_type,
             check: "type IN ('income', 'expense')"
           )

    create constraint(:recurring_rules, :valid_recurring_frequency,
             check: "frequency IN ('weekly', 'biweekly', 'monthly', 'yearly')"
           )

    create constraint(:recurring_rules, :valid_recurring_values,
             check: "amount_cents > 0 AND day_of_month BETWEEN 1 AND 28"
           )
  end
end
