defmodule Lianance.Repo.Migrations.CreateRecurringRuleAmountChanges do
  use Ecto.Migration

  def change do
    create table(:recurring_rule_amount_changes, primary_key: false) do
      add(:id, :binary_id, primary_key: true)
      add(:user_id, references(:users, type: :binary_id, on_delete: :delete_all), null: false)

      add(
        :recurring_rule_id,
        references(:recurring_rules, type: :binary_id, on_delete: :delete_all),
        null: false
      )

      add(:amount_cents, :bigint, null: false)
      add(:effective_from, :date, null: false)
      add(:note, :string)

      timestamps(type: :utc_datetime)
    end

    create(index(:recurring_rule_amount_changes, [:user_id]))

    create(
      unique_index(:recurring_rule_amount_changes, [:recurring_rule_id, :effective_from],
        name: :recurring_rule_amount_changes_rule_effective_from_index
      )
    )

    create(
      constraint(:recurring_rule_amount_changes, :valid_amount_change_amount,
        check: "amount_cents > 0"
      )
    )
  end
end
