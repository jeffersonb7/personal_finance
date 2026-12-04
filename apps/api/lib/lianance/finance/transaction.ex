defmodule Lianance.Finance.Transaction do
  use Lianance.Schema

  @types ~w(income expense transfer)
  @statuses ~w(cleared pending)

  schema "transactions" do
    field :description, :string
    field :amount_cents, :integer
    field :type, :string
    field :status, :string, default: "cleared"
    field :occurred_on, :date
    field :billing_month, :string
    field :installment_number, :integer
    field :external_id, :string
    field :notes, Lianance.Ecto.EncryptedText
    field :tags, {:array, :string}, default: []

    belongs_to :user, Lianance.Accounts.User
    belongs_to :category, Lianance.Finance.Category
    belongs_to :account, Lianance.Finance.Account
    belongs_to :to_account, Lianance.Finance.Account
    belongs_to :credit_card, Lianance.Finance.CreditCard
    belongs_to :installment_group, Lianance.Finance.InstallmentGroup
    belongs_to :recurring_rule, Lianance.Finance.RecurringRule

    timestamps()
  end

  def changeset(tx, attrs) do
    tx
    |> cast(attrs, [
      :user_id,
      :category_id,
      :account_id,
      :to_account_id,
      :credit_card_id,
      :installment_group_id,
      :recurring_rule_id,
      :description,
      :amount_cents,
      :type,
      :status,
      :occurred_on,
      :billing_month,
      :installment_number,
      :external_id,
      :notes,
      :tags
    ])
    |> validate_required([:user_id, :category_id, :description, :amount_cents, :type, :occurred_on])
    |> normalize_notes()
    |> validate_length(:notes, max: 500)
    |> validate_inclusion(:type, @types)
    |> validate_inclusion(:status, @statuses)
    |> validate_number(:amount_cents, greater_than: 0)
    |> validate_format(:billing_month, ~r/^\d{4}-\d{2}$/)
    |> unique_constraint(:external_id, name: :transactions_user_external_id_uidx)
    |> foreign_key_constraint(:user_id)
    |> foreign_key_constraint(:category_id)
    |> foreign_key_constraint(:account_id)
    |> foreign_key_constraint(:credit_card_id)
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
