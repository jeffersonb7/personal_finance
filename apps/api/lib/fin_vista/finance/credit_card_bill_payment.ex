defmodule FinVista.Finance.CreditCardBillPayment do
  use FinVista.Schema

  schema "credit_card_bill_payments" do
    field :billing_month, :string
    field :amount_cents, :integer
    field :paid_on, :date
    field :notes, FinVista.Ecto.EncryptedText

    belongs_to :user, FinVista.Accounts.User
    belongs_to :credit_card, FinVista.Finance.CreditCard
    belongs_to :account, FinVista.Finance.Account

    timestamps()
  end

  def changeset(payment, attrs) do
    payment
    |> cast(attrs, [
      :user_id,
      :credit_card_id,
      :account_id,
      :billing_month,
      :amount_cents,
      :paid_on,
      :notes
    ])
    |> validate_required([
      :user_id,
      :credit_card_id,
      :account_id,
      :billing_month,
      :amount_cents,
      :paid_on
    ])
    |> normalize_notes()
    |> validate_length(:notes, max: 500)
    |> validate_number(:amount_cents, greater_than: 0)
    |> validate_format(:billing_month, ~r/^\d{4}-\d{2}$/)
    |> foreign_key_constraint(:user_id)
    |> foreign_key_constraint(:credit_card_id)
    |> foreign_key_constraint(:account_id)
  end

  defp normalize_notes(changeset) do
    case get_change(changeset, :notes) do
      notes when is_binary(notes) ->
        case String.trim(notes) do
          "" -> put_change(changeset, :notes, nil)
          trimmed -> put_change(changeset, :notes, trimmed)
        end

      _ ->
        changeset
    end
  end
end
