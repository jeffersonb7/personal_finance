defmodule FinVista.Finance.RecurringRuleAmountChange do
  use FinVista.Schema

  alias FinVista.Finance.RecurringRule

  schema "recurring_rule_amount_changes" do
    field(:amount_cents, :integer)
    field(:effective_from, :date)
    field(:note, :string)

    belongs_to(:user, FinVista.Accounts.User)
    belongs_to(:recurring_rule, FinVista.Finance.RecurringRule)

    timestamps()
  end

  def changeset(change, attrs, rule \\ nil) do
    change
    |> cast(attrs, [:user_id, :recurring_rule_id, :amount_cents, :effective_from, :note])
    |> validate_required([:user_id, :recurring_rule_id, :amount_cents, :effective_from])
    |> validate_number(:amount_cents, greater_than: 0)
    |> validate_length(:note, max: 255)
    |> validate_effective_from_bounds(rule)
    |> unique_constraint([:recurring_rule_id, :effective_from],
      name: :recurring_rule_amount_changes_rule_effective_from_index,
      message: "já existe uma alteração programada para esta data"
    )
    |> foreign_key_constraint(:user_id)
    |> foreign_key_constraint(:recurring_rule_id)
  end

  defp validate_effective_from_bounds(changeset, %RecurringRule{} = rule) do
    case get_field(changeset, :effective_from) do
      %Date{} = effective_from ->
        changeset
        |> validate_not_before_start(effective_from, rule.start_date)
        |> validate_not_after_end(effective_from, rule.end_date)

      _ ->
        changeset
    end
  end

  defp validate_effective_from_bounds(changeset, _), do: changeset

  defp validate_not_before_start(changeset, effective_from, %Date{} = start_date) do
    if Date.compare(effective_from, start_date) == :lt do
      add_error(
        changeset,
        :effective_from,
        "não pode ser anterior à data de início da recorrência (#{Date.to_iso8601(start_date)})"
      )
    else
      changeset
    end
  end

  defp validate_not_before_start(changeset, _effective_from, _), do: changeset

  defp validate_not_after_end(changeset, effective_from, %Date{} = end_date) do
    if Date.compare(effective_from, end_date) == :gt do
      add_error(
        changeset,
        :effective_from,
        "não pode ser posterior à data de término da recorrência (#{Date.to_iso8601(end_date)})"
      )
    else
      changeset
    end
  end

  defp validate_not_after_end(changeset, _effective_from, _), do: changeset
end
