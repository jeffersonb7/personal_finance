defmodule FinVista.Repo.Migrations.CreateCategories do
  use Ecto.Migration

  def change do
    create table(:categories, primary_key: false) do
      add :id, :binary_id, primary_key: true
      add :user_id, references(:users, type: :binary_id, on_delete: :delete_all), null: false
      add :parent_id, references(:categories, type: :binary_id, on_delete: :nilify_all)
      add :name, :string, null: false
      add :type, :string, null: false
      add :bucket, :string, null: false
      add :monthly_budget_cents, :bigint, default: 0
      add :color, :string, null: false, default: "#475569"
      add :icon, :string, null: false, default: "Tag"

      timestamps(type: :utc_datetime)
    end

    create index(:categories, [:user_id])
    create unique_index(:categories, [:user_id, :type, :name])

    create constraint(:categories, :valid_category_type, check: "type IN ('income', 'expense')")

    create constraint(:categories, :valid_category_bucket,
             check: "bucket IN ('essential', 'lifestyle', 'savings', 'income')"
           )

    create constraint(:categories, :budget_non_negative,
             check: "monthly_budget_cents IS NULL OR monthly_budget_cents >= 0"
           )
  end
end
