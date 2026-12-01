defmodule FinVistaWeb.JSON do
  @moduledoc """
  Consistent JSON serialization and Ecto.Changeset error formatting.
  """

  import Plug.Conn
  require Logger
  alias FinVista.Accounts.User
  alias FinVista.Finance.{Account, Category, CreditCard, InstallmentGroup, RecurringRule, Transaction}
  alias FinVista.Planning.FinancialGoal
  alias FinVista.Projections.{BalanceSnapshot, Scenario}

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
    Logger.warning("Unhandled API error: #{inspect(reason)}")
    send_json(conn, 400, %{errors: %{detail: "Não foi possível processar a requisição"}})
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
    total_installments =
      case t.installment_group do
        %InstallmentGroup{total_installments: n} -> n
        _ -> nil
      end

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
      total_installments: total_installments,
      notes: t.notes,
      tags: t.tags
    }
  end

  def recurring_rule(%RecurringRule{} = r) do
    %{
      id: r.id,
      description: r.description,
      amount_cents: r.amount_cents,
      type: r.type,
      frequency: r.frequency,
      day_of_month: r.day_of_month,
      start_date: r.start_date,
      end_date: r.end_date,
      is_fixed: r.is_fixed,
      active: r.active,
      category_id: r.category_id,
      account_id: r.account_id,
      credit_card_id: r.credit_card_id
    }
  end

  def goal_enriched(%{
        goal: %FinancialGoal{} = g,
        remaining_cents: rem_cents,
        progress_percent: pct,
        estimated_months_remaining: est_months
      }) do
    %{
      id: g.id,
      name: g.name,
      target_amount_cents: g.target_amount_cents,
      current_amount_cents: g.current_amount_cents,
      monthly_contribution_cents: g.monthly_contribution_cents,
      deadline: g.deadline,
      priority: g.priority,
      color: g.color,
      linked_account_id: g.linked_account_id,
      remaining_cents: rem_cents,
      progress_percent: pct,
      estimated_months_remaining: est_months
    }
  end

  def scenario(%Scenario{} = s) do
    %{
      id: s.id,
      name: s.name,
      income_delta_bps: s.income_delta_bps,
      variable_expense_cut_bps: s.variable_expense_cut_bps,
      extra_monthly_investment_cents: s.extra_monthly_investment_cents,
      annual_investment_return_bps: s.annual_investment_return_bps,
      annual_inflation_bps: s.annual_inflation_bps,
      one_time_event_amount_cents: s.one_time_event_amount_cents,
      one_time_event_month_offset: s.one_time_event_month_offset,
      one_time_event_label: s.one_time_event_label,
      income_pause_months: s.income_pause_months
    }
  end

  def snapshot(%BalanceSnapshot{} = s) do
    %{
      id: s.id,
      snapshot_date: s.snapshot_date,
      liquid_balance_cents: s.liquid_balance_cents,
      invested_balance_cents: s.invested_balance_cents,
      debt_balance_cents: s.debt_balance_cents,
      net_worth_cents: s.net_worth_cents
    }
  end
end
