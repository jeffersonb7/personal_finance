defmodule Lianance.Repo.Migrations.CreateGoalsScenariosAndSnapshots do
  use Ecto.Migration

  def change do
    create table(:financial_goals, primary_key: false) do
      add :id, :binary_id, primary_key: true
      add :user_id, references(:users, type: :binary_id, on_delete: :delete_all), null: false
      add :linked_account_id, references(:accounts, type: :binary_id, on_delete: :nilify_all)
      add :name, :string, null: false
      add :target_amount_cents, :bigint, null: false
      add :current_amount_cents, :bigint, null: false, default: 0
      add :monthly_contribution_cents, :bigint, null: false, default: 0
      add :deadline, :date, null: false
      add :priority, :string, null: false, default: "medium"
      add :color, :string, null: false, default: "#2B5F8A"

      timestamps(type: :utc_datetime)
    end

    create index(:financial_goals, [:user_id])

    create constraint(:financial_goals, :valid_goal_amounts,
             check: "target_amount_cents > 0 AND current_amount_cents >= 0 AND monthly_contribution_cents >= 0"
           )

    create constraint(:financial_goals, :valid_goal_priority,
             check: "priority IN ('high', 'medium', 'low')"
           )

    create table(:projection_scenarios, primary_key: false) do
      add :id, :binary_id, primary_key: true
      add :user_id, references(:users, type: :binary_id, on_delete: :delete_all), null: false
      add :name, :string, null: false
      add :income_delta_bps, :integer, null: false, default: 0
      add :variable_expense_cut_bps, :integer, null: false, default: 0
      add :extra_monthly_investment_cents, :bigint, null: false, default: 0
      add :annual_investment_return_bps, :integer, null: false, default: 1125
      add :annual_inflation_bps, :integer, null: false, default: 450
      add :one_time_event_amount_cents, :bigint, null: false, default: 0
      add :one_time_event_month_offset, :smallint, null: false, default: 2
      add :one_time_event_label, :string, default: "Evento extraordinário"
      add :income_pause_months, :smallint, null: false, default: 0

      timestamps(type: :utc_datetime)
    end

    create index(:projection_scenarios, [:user_id])

    create table(:balance_snapshots, primary_key: false) do
      add :id, :binary_id, primary_key: true
      add :user_id, references(:users, type: :binary_id, on_delete: :delete_all), null: false
      add :snapshot_date, :date, null: false
      add :liquid_balance_cents, :bigint, null: false
      add :invested_balance_cents, :bigint, null: false
      add :debt_balance_cents, :bigint, null: false
      add :net_worth_cents, :bigint, null: false

      timestamps(type: :utc_datetime, updated_at: false)
    end

    create unique_index(:balance_snapshots, [:user_id, :snapshot_date])
  end
end
