defmodule Lianance.Repo.Migrations.ExtendPaymentDaysTo31 do
  use Ecto.Migration

  def up do
    drop constraint(:credit_cards, :valid_closing_and_due_days)

    create constraint(:credit_cards, :valid_closing_and_due_days,
             check: "closing_day BETWEEN 1 AND 31 AND due_day BETWEEN 1 AND 31"
           )

    drop constraint(:recurring_rules, :valid_recurring_values)

    create constraint(:recurring_rules, :valid_recurring_values,
             check: "amount_cents > 0 AND day_of_month BETWEEN 1 AND 31"
           )
  end

  def down do
    drop constraint(:credit_cards, :valid_closing_and_due_days)

    create constraint(:credit_cards, :valid_closing_and_due_days,
             check: "closing_day BETWEEN 1 AND 28 AND due_day BETWEEN 1 AND 28"
           )

    drop constraint(:recurring_rules, :valid_recurring_values)

    create constraint(:recurring_rules, :valid_recurring_values,
             check: "amount_cents > 0 AND day_of_month BETWEEN 1 AND 28"
           )
  end
end
