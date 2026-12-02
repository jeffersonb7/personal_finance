defmodule FinVistaWeb.JSON do
  @moduledoc """
  Consistent JSON serialization and Ecto.Changeset error formatting.
  """

  import Plug.Conn
  require Logger
  alias FinVista.Accounts.User

  alias FinVista.Finance.{
    Account,
    Category,
    CreditCard,
    CreditCardBillPayment,
    InstallmentGroup,
    RecurringRule,
    RecurringRuleAmountChange,
    Transaction
  }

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

  def send_error(conn, {:validation, fields}) when is_map(fields) do
    detail =
      fields
      |> Enum.map(fn {field, msgs} -> "#{translate_field(field)}: #{Enum.join(msgs, ", ")}" end)
      |> Enum.join(" · ")

    send_json(conn, 422, %{errors: %{detail: detail, fields: fields}})
  end

  def send_error(conn, %Ecto.Changeset{} = changeset) do
    fields =
      Ecto.Changeset.traverse_errors(changeset, fn {msg, opts} ->
        translate_ecto_error(msg, opts)
      end)

    detail =
      fields
      |> Enum.map(fn {field, msgs} -> "#{translate_field(field)}: #{Enum.join(msgs, ", ")}" end)
      |> Enum.join(" · ")

    send_json(conn, 422, %{errors: %{detail: detail, fields: fields}})
  end

  def send_error(conn, reason) do
    Logger.warning("Unhandled API error: #{inspect(reason)}")
    send_json(conn, 400, %{errors: %{detail: "Não foi possível processar a requisição"}})
  end

  defp translate_ecto_error("has already been taken", _opts), do: "já está cadastrado"
  defp translate_ecto_error("can't be blank", _opts), do: "é obrigatório"
  defp translate_ecto_error("has invalid format", _opts), do: "formato inválido"
  defp translate_ecto_error("is invalid", _opts), do: "valor inválido"

  defp translate_ecto_error("should be at least %{count} character(s)", opts),
    do: "deve ter no mínimo #{Keyword.get(opts, :count)} caracteres"

  defp translate_ecto_error("should be at most %{count} character(s)", opts),
    do: "deve ter no máximo #{Keyword.get(opts, :count)} caracteres"

  defp translate_ecto_error("must be greater than %{number}", opts),
    do: "deve ser maior que #{Keyword.get(opts, :number)}"

  defp translate_ecto_error("must be greater than or equal to %{number}", opts),
    do: "deve ser maior ou igual a #{Keyword.get(opts, :number)}"

  defp translate_ecto_error(msg, opts) do
    Regex.replace(~r"%{(\w+)}", msg, fn _, key ->
      opts |> Keyword.get(String.to_existing_atom(key), key) |> to_string()
    end)
  end

  defp translate_field(:email), do: "E-mail"
  defp translate_field(:password), do: "Senha"
  defp translate_field(:name), do: "Nome"
  defp translate_field(:amount_cents), do: "Valor"
  defp translate_field(:limit_cents), do: "Limite"
  defp translate_field(:closing_day), do: "Dia de fechamento"
  defp translate_field(:due_day), do: "Dia de vencimento"
  defp translate_field(:effective_from), do: "Vigência"
  defp translate_field(:note), do: "Observação"
  defp translate_field(:notes), do: "Observação"
  defp translate_field(:installments), do: "Parcelas"
  defp translate_field(:payment_method), do: "Forma de pagamento"
  defp translate_field(:account_id), do: "Conta bancária"
  defp translate_field(:credit_card_id), do: "Cartão de crédito"
  defp translate_field(:purchase_date), do: "Data da compra"
  defp translate_field(:months), do: "Horizonte"
  defp translate_field(:billing_month), do: "Mês da fatura"
  defp translate_field(:paid_on), do: "Data do pagamento"

  defp translate_field(other),
    do: other |> Atom.to_string() |> String.replace("_", " ") |> String.capitalize()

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
      } = summary) do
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
      current_bill_paid_cents: Map.get(summary, :current_bill_paid_cents, 0),
      current_bill_remaining_cents: Map.get(summary, :current_bill_remaining_cents, current_bill),
      upcoming_bills: upcoming
    }
  end

  def card_bill_payment(%CreditCardBillPayment{} = p) do
    %{
      id: p.id,
      credit_card_id: p.credit_card_id,
      account_id: p.account_id,
      billing_month: p.billing_month,
      amount_cents: p.amount_cents,
      paid_on: p.paid_on,
      notes: p.notes,
      inserted_at: p.inserted_at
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
      recurring_rule_id: t.recurring_rule_id,
      notes: t.notes,
      tags: t.tags
    }
  end

  def recurring_rule(%RecurringRule{} = r) do
    changes =
      case r.amount_changes do
        list when is_list(list) -> Enum.map(list, &recurring_rule_amount_change/1)
        _ -> []
      end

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
      credit_card_id: r.credit_card_id,
      amount_changes: changes
    }
  end

  def recurring_rule_amount_change(%RecurringRuleAmountChange{} = c) do
    %{
      id: c.id,
      recurring_rule_id: c.recurring_rule_id,
      amount_cents: c.amount_cents,
      effective_from: c.effective_from,
      note: c.note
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
