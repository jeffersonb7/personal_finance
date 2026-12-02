defmodule FinVista.Repo.Migrations.AddBenefitAccountType do
  use Ecto.Migration

  def up do
    drop constraint(:accounts, :valid_account_type)

    create constraint(:accounts, :valid_account_type,
             check: "type IN ('checking', 'savings', 'investment', 'cash', 'debt', 'benefit')"
           )
  end

  def down do
    drop constraint(:accounts, :valid_account_type)

    create constraint(:accounts, :valid_account_type,
             check: "type IN ('checking', 'savings', 'investment', 'cash', 'debt')"
           )
  end
end
