defmodule Lianance.Finance.CreditCard do
  use Lianance.Schema

  @brands ~w(Visa Mastercard Elo Amex)

  schema "credit_cards" do
    field :name, :string
    field :institution, Lianance.Ecto.EncryptedText
    field :brand, :string, default: "Mastercard"
    field :limit_cents, :integer
    field :closing_day, :integer
    field :due_day, :integer
    field :color, :string, default: "#2B5F8A"
    field :archived_at, :utc_datetime

    belongs_to :user, Lianance.Accounts.User
    belongs_to :default_payment_account, Lianance.Finance.Account
    has_many :transactions, Lianance.Finance.Transaction
    has_many :installment_groups, Lianance.Finance.InstallmentGroup

    timestamps()
  end

  def changeset(card, attrs) do
    card
    |> cast(attrs, [
      :user_id,
      :default_payment_account_id,
      :name,
      :institution,
      :brand,
      :limit_cents,
      :closing_day,
      :due_day,
      :color,
      :archived_at
    ])
    |> validate_required([:user_id, :name, :institution, :limit_cents, :closing_day, :due_day])
    |> validate_inclusion(:brand, @brands)
    |> validate_number(:limit_cents, greater_than: 0)
    |> validate_inclusion(:closing_day, 1..31)
    |> validate_inclusion(:due_day, 1..31)
    |> foreign_key_constraint(:user_id)
    |> foreign_key_constraint(:default_payment_account_id)
  end
end
