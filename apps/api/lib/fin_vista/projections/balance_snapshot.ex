defmodule FinVista.Projections.BalanceSnapshot do
  use FinVista.Schema

  schema "balance_snapshots" do
    field :snapshot_date, :date
    field :liquid_balance_cents, :integer
    field :invested_balance_cents, :integer
    field :debt_balance_cents, :integer
    field :net_worth_cents, :integer

    belongs_to :user, FinVista.Accounts.User

    timestamps(updated_at: false)
  end

  def changeset(snapshot, attrs) do
    snapshot
    |> cast(attrs, [
      :user_id,
      :snapshot_date,
      :liquid_balance_cents,
      :invested_balance_cents,
      :debt_balance_cents,
      :net_worth_cents
    ])
    |> validate_required([
      :user_id,
      :snapshot_date,
      :liquid_balance_cents,
      :invested_balance_cents,
      :debt_balance_cents,
      :net_worth_cents
    ])
    |> unique_constraint([:user_id, :snapshot_date])
    |> foreign_key_constraint(:user_id)
  end
end
