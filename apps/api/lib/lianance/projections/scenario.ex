defmodule Lianance.Projections.Scenario do
  use Lianance.Schema

  schema "projection_scenarios" do
    field :name, :string
    field :income_delta_bps, :integer, default: 0
    field :variable_expense_cut_bps, :integer, default: 0
    field :extra_monthly_investment_cents, :integer, default: 0
    field :annual_investment_return_bps, :integer, default: 1125
    field :annual_inflation_bps, :integer, default: 450
    field :one_time_event_amount_cents, :integer, default: 0
    field :one_time_event_month_offset, :integer, default: 2
    field :one_time_event_label, :string, default: "Evento extraordinário"
    field :income_pause_months, :integer, default: 0

    belongs_to :user, Lianance.Accounts.User

    timestamps()
  end

  def changeset(scenario, attrs) do
    scenario
    |> cast(attrs, [
      :user_id,
      :name,
      :income_delta_bps,
      :variable_expense_cut_bps,
      :extra_monthly_investment_cents,
      :annual_investment_return_bps,
      :annual_inflation_bps,
      :one_time_event_amount_cents,
      :one_time_event_month_offset,
      :one_time_event_label,
      :income_pause_months
    ])
    |> validate_required([:user_id, :name])
    |> validate_number(:income_pause_months, greater_than_or_equal_to: 0, less_than_or_equal_to: 24)
    |> foreign_key_constraint(:user_id)
  end
end
