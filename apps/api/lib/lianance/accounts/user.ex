defmodule Lianance.Accounts.User do
  use Lianance.Schema

  schema "users" do
    field :email, :string
    field :name, :string
    field :password, :string, virtual: true, redact: true
    field :password_hash, :string, redact: true
    field :currency, :string, default: "BRL"
    field :safety_threshold_cents, :integer, default: 500_000
    field :timezone, :string, default: "America/Sao_Paulo"

    has_many :accounts, Lianance.Finance.Account
    has_many :credit_cards, Lianance.Finance.CreditCard
    has_many :categories, Lianance.Finance.Category
    has_many :transactions, Lianance.Finance.Transaction
    has_many :recurring_rules, Lianance.Finance.RecurringRule
    has_many :financial_goals, Lianance.Planning.FinancialGoal
    has_many :projection_scenarios, Lianance.Projections.Scenario

    timestamps()
  end

  def changeset(user, attrs) do
    user
    |> cast(attrs, [:email, :name, :password_hash, :currency, :safety_threshold_cents, :timezone])
    |> validate_required([:email, :name])
    |> validate_format(:email, ~r/^[^\s]+@[^\s]+$/)
    |> validate_length(:currency, is: 3)
    |> validate_number(:safety_threshold_cents, greater_than_or_equal_to: 0)
    |> unique_constraint(:email)
  end
end
