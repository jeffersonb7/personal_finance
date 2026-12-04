defmodule Lianance.Planning.FinancialGoal do
  use Lianance.Schema

  @priorities ~w(high medium low)

  schema "financial_goals" do
    field :name, :string
    field :target_amount_cents, :integer
    field :current_amount_cents, :integer, default: 0
    field :monthly_contribution_cents, :integer, default: 0
    field :deadline, :date
    field :priority, :string, default: "medium"
    field :color, :string, default: "#2B5F8A"

    belongs_to :user, Lianance.Accounts.User
    belongs_to :linked_account, Lianance.Finance.Account

    timestamps()
  end

  def changeset(goal, attrs) do
    goal
    |> cast(attrs, [
      :user_id,
      :linked_account_id,
      :name,
      :target_amount_cents,
      :current_amount_cents,
      :monthly_contribution_cents,
      :deadline,
      :priority,
      :color
    ])
    |> validate_required([:user_id, :name, :target_amount_cents, :deadline])
    |> validate_inclusion(:priority, @priorities)
    |> validate_number(:target_amount_cents, greater_than: 0)
    |> validate_number(:current_amount_cents, greater_than_or_equal_to: 0)
    |> validate_number(:monthly_contribution_cents, greater_than_or_equal_to: 0)
    |> foreign_key_constraint(:user_id)
  end
end
