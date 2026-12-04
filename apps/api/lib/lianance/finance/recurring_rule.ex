defmodule Lianance.Finance.RecurringRule do
  use Lianance.Schema

  @types ~w(income expense)
  @frequencies ~w(weekly biweekly monthly yearly)

  schema "recurring_rules" do
    field(:description, :string)
    field(:amount_cents, :integer)
    field(:type, :string)
    field(:frequency, :string, default: "monthly")
    field(:day_of_month, :integer)
    field(:start_date, :date)
    field(:end_date, :date)
    field(:is_fixed, :boolean, default: true)
    field(:active, :boolean, default: true)

    belongs_to(:user, Lianance.Accounts.User)
    belongs_to(:category, Lianance.Finance.Category)
    belongs_to(:account, Lianance.Finance.Account)
    belongs_to(:credit_card, Lianance.Finance.CreditCard)

    has_many(:amount_changes, Lianance.Finance.RecurringRuleAmountChange,
      preload_order: [asc: :effective_from]
    )

    timestamps()
  end

  def changeset(rule, attrs) do
    rule
    |> cast(attrs, [
      :user_id,
      :category_id,
      :account_id,
      :credit_card_id,
      :description,
      :amount_cents,
      :type,
      :frequency,
      :day_of_month,
      :start_date,
      :end_date,
      :is_fixed,
      :active
    ])
    |> validate_required([
      :user_id,
      :category_id,
      :description,
      :amount_cents,
      :type,
      :frequency,
      :day_of_month,
      :start_date
    ])
    |> validate_inclusion(:type, @types)
    |> validate_inclusion(:frequency, @frequencies)
    |> validate_number(:amount_cents, greater_than: 0)
    |> validate_inclusion(:day_of_month, 1..31)
    |> foreign_key_constraint(:user_id)
    |> foreign_key_constraint(:category_id)
  end

  @doc """
  Resolves the effective amount in cents for a recurring rule on a given occurrence date.
  Uses the most recent scheduled amount change with `effective_from <= date`,
  falling back to the rule's initial `amount_cents`.
  """
  def effective_amount_cents(
        %__MODULE__{amount_changes: changes, amount_cents: base},
        %Date{} = date
      )
      when is_list(changes) do
    changes
    |> Enum.filter(&(Date.compare(&1.effective_from, date) != :gt))
    |> Enum.max_by(& &1.effective_from, Date, fn -> nil end)
    |> case do
      nil -> base
      change -> change.amount_cents
    end
  end

  def effective_amount_cents(%__MODULE__{amount_cents: base}, %Date{}), do: base

  @doc """
  Computes the occurrence date for a recurring rule within a given year and month.
  """
  def occurrence_date_in_month(%__MODULE__{day_of_month: day_of_month}, year, month) do
    first = Date.new!(year, month, 1)
    day = min(day_of_month, Date.days_in_month(first))
    Date.new!(year, month, day)
  end
end
