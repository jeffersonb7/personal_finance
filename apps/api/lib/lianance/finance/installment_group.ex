defmodule Lianance.Finance.InstallmentGroup do
  use Lianance.Schema

  schema "installment_groups" do
    field :description, :string
    field :total_amount_cents, :integer
    field :total_installments, :integer
    field :purchase_date, :date

    belongs_to :user, Lianance.Accounts.User
    belongs_to :credit_card, Lianance.Finance.CreditCard
    has_many :transactions, Lianance.Finance.Transaction

    timestamps()
  end

  def changeset(group, attrs) do
    group
    |> cast(attrs, [
      :user_id,
      :credit_card_id,
      :description,
      :total_amount_cents,
      :total_installments,
      :purchase_date
    ])
    |> validate_required([
      :user_id,
      :credit_card_id,
      :description,
      :total_amount_cents,
      :total_installments,
      :purchase_date
    ])
    |> validate_number(:total_amount_cents, greater_than: 0)
    |> validate_inclusion(:total_installments, 2..48)
    |> foreign_key_constraint(:user_id)
    |> foreign_key_constraint(:credit_card_id)
  end
end
