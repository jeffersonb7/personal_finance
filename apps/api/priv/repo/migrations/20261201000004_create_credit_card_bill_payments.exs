defmodule Lianance.Repo.Migrations.CreateCreditCardBillPayments do
  use Ecto.Migration

  def change do
    create table(:credit_card_bill_payments, primary_key: false) do
      add(:id, :binary_id, primary_key: true)
      add(:user_id, references(:users, type: :binary_id, on_delete: :delete_all), null: false)

      add(
        :credit_card_id,
        references(:credit_cards, type: :binary_id, on_delete: :delete_all),
        null: false
      )

      add(
        :account_id,
        references(:accounts, type: :binary_id, on_delete: :delete_all),
        null: false
      )

      add(:billing_month, :string, size: 7, null: false)
      add(:amount_cents, :bigint, null: false)
      add(:paid_on, :date, null: false)
      add(:notes, :text)

      timestamps(type: :utc_datetime)
    end

    create(index(:credit_card_bill_payments, [:user_id]))
    create(index(:credit_card_bill_payments, [:credit_card_id, :billing_month]))
    create(index(:credit_card_bill_payments, [:account_id]))

    create(
      constraint(:credit_card_bill_payments, :valid_card_bill_payment_amount,
        check: "amount_cents > 0"
      )
    )

    create(
      constraint(:credit_card_bill_payments, :valid_card_bill_payment_month,
        check: "billing_month ~ '^[0-9]{4}-[0-9]{2}$'"
      )
    )
  end
end
