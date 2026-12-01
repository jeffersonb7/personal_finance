defmodule FinVista.Planning do
  @moduledoc """
  Planning Context covering:
  - FV-010: Category Budgets & 50/30/20 Rule Diagnostics
  - FV-011: Recurring Rules (Fixed Income & Expenses)
  - FV-012: Financial Goals with Deadline / Months Remaining Calculation
  """

  import Ecto.Query
  alias FinVista.Repo
  alias FinVista.Finance
  alias FinVista.Finance.{Billing, Category, RecurringRule, Transaction}
  alias FinVista.Planning.FinancialGoal

  # ============================================================================
  # BUDGETS & 50/30/20 (FV-010)
  # ============================================================================

  def create_category(user_id, attrs) do
    params = stringify_keys(attrs)

    %Category{}
    |> Category.changeset(Map.put(params, "user_id", user_id))
    |> Repo.insert()
  end

  def update_category(user_id, category_id, attrs) do
    case Finance.get_category(user_id, category_id) do
      nil ->
        {:error, :not_found}

      %Category{} = cat ->
        cat
        |> Category.changeset(Map.delete(stringify_keys(attrs), "user_id"))
        |> Repo.update()
    end
  end

  def delete_category(user_id, category_id) do
    case Finance.get_category(user_id, category_id) do
      nil ->
        {:error, :not_found}

      %Category{} = cat ->
        cat
        |> Ecto.Changeset.change()
        |> Ecto.Changeset.foreign_key_constraint(:id,
          name: :transactions_category_id_fkey,
          message: "possui lançamentos vinculados"
        )
        |> Ecto.Changeset.foreign_key_constraint(:id,
          name: :recurring_rules_category_id_fkey,
          message: "possui recorrências vinculadas"
        )
        |> Repo.delete()
    end
  end

  def budgets_overview(user_id, month_key \\ Billing.current_month_key()) do
    {:ok, start_date} = Date.from_iso8601("#{month_key}-01")
    end_date = Date.end_of_month(start_date)

    categories =
      Repo.all(
        from c in Category,
          where: c.user_id == ^user_id,
          order_by: [asc: c.name]
      )

    month_txs =
      Repo.all(
        from t in Transaction,
          where:
            t.user_id == ^user_id and
              (t.billing_month == ^month_key or
                 (is_nil(t.credit_card_id) and t.occurred_on >= ^start_date and
                    t.occurred_on <= ^end_date))
      )

    month_income_cents =
      month_txs
      |> Enum.filter(&(&1.type == "income"))
      |> Enum.reduce(0, &(&1.amount_cents + &2))

    spent_by_cat =
      month_txs
      |> Enum.filter(&(&1.type == "expense"))
      |> Enum.reduce(%{}, fn tx, acc ->
        Map.update(acc, tx.category_id, tx.amount_cents, &(&1 + tx.amount_cents))
      end)

    expense_categories = Enum.filter(categories, &(&1.type == "expense"))

    category_items =
      Enum.map(expense_categories, fn cat ->
        spent = Map.get(spent_by_cat, cat.id, 0)
        budget = cat.monthly_budget_cents || 0
        pct = if budget > 0, do: Float.round(spent / budget * 100, 1), else: 0.0

        status =
          cond do
            budget > 0 and spent > budget -> "over"
            budget > 0 and pct >= 80.0 -> "warning"
            true -> "ok"
          end

        %{
          category_id: cat.id,
          name: cat.name,
          bucket: cat.bucket,
          color: cat.color,
          spent_cents: spent,
          budget_cents: budget,
          percent_used: pct,
          status: status
        }
      end)

    essential_cents =
      category_items
      |> Enum.filter(&(&1.bucket == "essential"))
      |> Enum.reduce(0, &(&1.spent_cents + &2))

    lifestyle_cents =
      category_items
      |> Enum.filter(&(&1.bucket == "lifestyle"))
      |> Enum.reduce(0, &(&1.spent_cents + &2))

    explicit_savings_cents =
      category_items
      |> Enum.filter(&(&1.bucket == "savings"))
      |> Enum.reduce(0, &(&1.spent_cents + &2))

    surplus_savings_cents = max(0, month_income_cents - essential_cents - lifestyle_cents)
    savings_cents = max(explicit_savings_cents, surplus_savings_cents)
    denom = max(1, month_income_cents)

    %{
      month: month_key,
      month_income_cents: month_income_cents,
      rule_50_30_20: %{
        essential_cents: essential_cents,
        essential_percent: Float.round(essential_cents / denom * 100, 1),
        lifestyle_cents: lifestyle_cents,
        lifestyle_percent: Float.round(lifestyle_cents / denom * 100, 1),
        savings_cents: savings_cents,
        savings_percent: Float.round(savings_cents / denom * 100, 1)
      },
      categories: category_items
    }
  end

  # ============================================================================
  # RECURRING RULES (FV-011)
  # ============================================================================

  def list_recurring_rules(user_id) do
    Repo.all(
      from r in RecurringRule,
        where: r.user_id == ^user_id,
        order_by: [asc: r.day_of_month, asc: r.description]
    )
  end

  def get_recurring_rule(user_id, id) do
    if valid_uuid?(id) do
      Repo.one(from r in RecurringRule, where: r.user_id == ^user_id and r.id == ^id)
    end
  end

  def create_recurring_rule(user_id, attrs) do
    params = stringify_keys(attrs)

    with :ok <- verify_fk(Finance.get_category(user_id, params["category_id"]), params["category_id"]),
         :ok <- verify_fk(Finance.get_account(user_id, params["account_id"]), params["account_id"]),
         :ok <- verify_fk(Finance.get_credit_card(user_id, params["credit_card_id"]), params["credit_card_id"]) do
      %RecurringRule{}
      |> RecurringRule.changeset(Map.put(params, "user_id", user_id))
      |> Repo.insert()
    end
  end

  def update_recurring_rule(user_id, id, attrs) do
    params = Map.delete(stringify_keys(attrs), "user_id")

    with %RecurringRule{} = rule <- get_recurring_rule(user_id, id),
         :ok <- verify_fk(Finance.get_category(user_id, params["category_id"]), params["category_id"]),
         :ok <- verify_fk(Finance.get_account(user_id, params["account_id"]), params["account_id"]),
         :ok <- verify_fk(Finance.get_credit_card(user_id, params["credit_card_id"]), params["credit_card_id"]) do
      rule
      |> RecurringRule.changeset(params)
      |> Repo.update()
    else
      nil -> {:error, :not_found}
      error -> error
    end
  end

  def delete_recurring_rule(user_id, id) do
    case get_recurring_rule(user_id, id) do
      nil -> {:error, :not_found}
      %RecurringRule{} = rule -> Repo.delete(rule)
    end
  end

  # ============================================================================
  # FINANCIAL GOALS (FV-012)
  # ============================================================================

  def list_goals(user_id) do
    Repo.all(
      from g in FinancialGoal,
        where: g.user_id == ^user_id,
        order_by: [asc: g.deadline]
    )
    |> Enum.map(&enrich_goal/1)
  end

  def get_goal(user_id, id) do
    if valid_uuid?(id) do
      Repo.one(from g in FinancialGoal, where: g.user_id == ^user_id and g.id == ^id)
    end
  end

  def create_goal(user_id, attrs) do
    params = stringify_keys(attrs)

    with :ok <- verify_fk(Finance.get_account(user_id, params["linked_account_id"]), params["linked_account_id"]) do
      %FinancialGoal{}
      |> FinancialGoal.changeset(Map.put(params, "user_id", user_id))
      |> Repo.insert()
      |> case do
        {:ok, goal} -> {:ok, enrich_goal(goal)}
        error -> error
      end
    end
  end

  def update_goal(user_id, id, attrs) do
    params = Map.delete(stringify_keys(attrs), "user_id")

    with %FinancialGoal{} = goal <- get_goal(user_id, id),
         :ok <- verify_fk(Finance.get_account(user_id, params["linked_account_id"]), params["linked_account_id"]) do
      goal
      |> FinancialGoal.changeset(params)
      |> Repo.update()
      |> case do
        {:ok, updated} -> {:ok, enrich_goal(updated)}
        error -> error
      end
    else
      nil -> {:error, :not_found}
      error -> error
    end
  end

  def delete_goal(user_id, id) do
    case get_goal(user_id, id) do
      nil -> {:error, :not_found}
      %FinancialGoal{} = goal -> Repo.delete(goal)
    end
  end

  def enrich_goal(%FinancialGoal{} = goal) do
    remaining = max(0, goal.target_amount_cents - goal.current_amount_cents)

    progress =
      if goal.target_amount_cents > 0 do
        min(100.0, Float.round(goal.current_amount_cents / goal.target_amount_cents * 100, 1))
      else
        0.0
      end

    estimated_months =
      cond do
        remaining == 0 -> 0
        goal.monthly_contribution_cents > 0 -> ceil(remaining / goal.monthly_contribution_cents)
        true -> nil
      end

    %{
      goal: goal,
      remaining_cents: remaining,
      progress_percent: progress,
      estimated_months_remaining: estimated_months
    }
  end

  defp verify_fk(_found, nil), do: :ok
  defp verify_fk(_found, ""), do: :ok
  defp verify_fk(nil, _id), do: {:error, :not_found}
  defp verify_fk(_, _id), do: :ok

  defp valid_uuid?(id) when is_binary(id) and byte_size(id) == 36,
    do: match?({:ok, _}, Ecto.UUID.cast(id))

  defp valid_uuid?(_), do: false

  defp stringify_keys(map) when is_map(map) do
    Map.new(map, fn
      {k, v} when is_atom(k) -> {Atom.to_string(k), v}
      {k, v} -> {k, v}
    end)
  end
end
