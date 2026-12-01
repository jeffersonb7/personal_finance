defmodule FinVistaWeb.JSON do
  @moduledoc """
  Consistent JSON serialization and Ecto.Changeset error formatting.
  """

  import Plug.Conn
  alias FinVista.Accounts.User
  alias FinVista.Finance.{Account, Category, CreditCard, InstallmentGroup, Transaction}

  def send_json(conn, status, payload) do
    conn
    |> put_resp_content_type("application/json")
    |> send_resp(status, Jason.encode!(payload))
  end

  def send_error(conn, :not_found) do
    send_json(conn, 404, %{errors: %{detail: "Recurso não encontrado"}})
  end

  def send_error(conn, :invalid_credentials) do
    send_json(conn, 401, %{errors: %{detail: "Credenciais inválidas"}})
  end

  def send_error(conn, :invalid_installment_params) do
    send_json(conn, 422, %{
      errors: %{detail: "Parâmetros de parcelamento inválidos (parcelas 2..48, valor > 0)"}
    })
  end

  def send_error(conn, %Ecto.Changeset{} = changeset) do
    errors =
      Ecto.Changeset.traverse_errors(changeset, fn {msg, opts} ->
        Regex.replace(~r"%{(\w+)}", msg, fn _, key ->
          opts |> Keyword.get(String.to_existing_atom(key), key) |> to_string()
        end)
      end)

    send_json(conn, 422, %{errors: errors})
  end

  def send_error(conn, reason) do
    send_json(conn, 400, %{errors: %{detail: inspect(reason)}})
  end

  def user(%User{} = u) do
    %{
      id: u.id,
      email: u.email,
      name: u.name,
      currency: u.currency,
      safety_threshold_cents: u.safety_threshold_cents,
      timezone: u.timezone,
      inserted_at: u.inserted_at
    }
  end

  def category(%Category{} = c) do
    %{
      id: c.id,
      name: c.name,
      type: c.type,
      bucket: c.bucket,
      monthly_budget_cents: c.monthly_budget_cents,
      color: c.color,
      icon: c.icon,
      parent_id: c.parent_id
    }
  end

  def account(%Account{} = a) do
    %{
      id: a.id,
      name: a.name,
      institution: a.institution,
      type: a.type,
      balance_cents: a.balance_cents,
      annual_yield_bps: a.annual_yield_bps,
      include_in_liquidity: a.include_in_liquidity,
      color: a.color,
      archived_at: a.archived_at
    }
  end

  def credit_card_summary(%{
        card: %CreditCard{} = c,
        used_limit_cents: used,
        available_limit_cents: avail,
        current_bill_cents: current_bill,
        upcoming_bills: upcoming
      }) do
    %{
      id: c.id,
      name: c.name,
      institution: c.institution,
      brand: c.brand,
      limit_cents: c.limit_cents,
      closing_day: c.closing_day,
      due_day: c.due_day,
      color: c.color,
      default_payment_account_id: c.default_payment_account_id,
      archived_at: c.archived_at,
      used_limit_cents: used,
      available_limit_cents: avail,
      current_bill_cents: current_bill,
      upcoming_bills: upcoming
    }
  end

  def credit_card(%CreditCard{} = c) do
    %{
      id: c.id,
      name: c.name,
      institution: c.institution,
      brand: c.brand,
      limit_cents: c.limit_cents,
      closing_day: c.closing_day,
      due_day: c.due_day,
      color: c.color,
      default_payment_account_id: c.default_payment_account_id,
      archived_at: c.archived_at
    }
  end

  def installment_group(%InstallmentGroup{} = g) do
    %{
      id: g.id,
      credit_card_id: g.credit_card_id,
      description: g.description,
      total_amount_cents: g.total_amount_cents,
      total_installments: g.total_installments,
      purchase_date: g.purchase_date
    }
  end

  def transaction(%Transaction{} = t) do
    %{
      id: t.id,
      description: t.description,
      amount_cents: t.amount_cents,
      type: t.type,
      status: t.status,
      occurred_on: t.occurred_on,
      billing_month: t.billing_month,
      category_id: t.category_id,
      account_id: t.account_id,
      to_account_id: t.to_account_id,
      credit_card_id: t.credit_card_id,
      installment_group_id: t.installment_group_id,
      installment_number: t.installment_number,
      notes: t.notes,
      tags: t.tags
    }
  end
end
