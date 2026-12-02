defmodule FinVista.Finance.Account do
  use FinVista.Schema

  @account_types ~w(checking savings investment cash debt benefit)

  schema "accounts" do
    field :name, :string
    field :institution, FinVista.Ecto.EncryptedText
    field :type, :string
    field :balance_cents, :integer, default: 0
    field :annual_yield_bps, :integer, default: 0
    field :include_in_liquidity, :boolean, default: true
    field :color, :string, default: "#475569"
    field :archived_at, :utc_datetime

    belongs_to :user, FinVista.Accounts.User
    has_many :transactions, FinVista.Finance.Transaction

    timestamps()
  end

  def changeset(account, attrs) do
    account
    |> cast(attrs, [
      :user_id,
      :name,
      :institution,
      :type,
      :balance_cents,
      :annual_yield_bps,
      :include_in_liquidity,
      :color,
      :archived_at
    ])
    |> validate_required([:user_id, :name, :institution, :type, :balance_cents])
    |> validate_inclusion(:type, @account_types)
    |> foreign_key_constraint(:user_id)
  end
end
