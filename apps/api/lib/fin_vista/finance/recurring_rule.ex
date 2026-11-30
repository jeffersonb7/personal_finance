defmodule FinVista.Finance.RecurringRule do
  use FinVista.Schema

  @types ~w(income expense)
  @frequencies ~w(weekly biweekly monthly yearly)

  schema "recurring_rules" do
    field :description, :string
    field :amount_cents, :integer
    field :type, :string
    field :frequency, :string, default: "monthly"
    field :day_of_month, :integer
    field :start_date, :date
    field :end_date, :date
    field :is_fixed, :boolean, default: true
    field :active, :boolean, default: true

    belongs_to :user, FinVista.Accounts.User
    belongs_to :category, FinVista.Finance.Category
    belongs_to :account, FinVista.Finance.Account
    belongs_to :credit_card, FinVista.Finance.CreditCard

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
    |> validate_inclusion(:day_of_month, 1..28)
    |> foreign_key_constraint(:user_id)
    |> foreign_key_constraint(:category_id)
  end
end
