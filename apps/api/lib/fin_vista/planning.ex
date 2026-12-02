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

  alias FinVista.Finance.{
    Billing,
    Category,
    RecurringRule,
    RecurringRuleAmountChange,
    Transaction
  }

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
        from(c in Category,
          where: c.user_id == ^user_id,
          order_by: [asc: c.name]
        )
      )

    month_txs =
      Repo.all(
        from(t in Transaction,
          where:
            t.user_id == ^user_id and
              (t.billing_month == ^month_key or
                 (is_nil(t.credit_card_id) and t.occurred_on >= ^start_date and
                    t.occurred_on <= ^end_date))
        )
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

    pct_of = fn cents ->
      if month_income_cents > 0, do: Float.round(cents / month_income_cents * 100, 1), else: 0.0
    end

    %{
      month: month_key,
      month_income_cents: month_income_cents,
      rule_50_30_20: %{
        essential_cents: essential_cents,
        essential_percent: pct_of.(essential_cents),
        lifestyle_cents: lifestyle_cents,
        lifestyle_percent: pct_of.(lifestyle_cents),
        savings_cents: savings_cents,
        savings_percent: pct_of.(savings_cents)
      },
      categories: category_items
    }
  end

  # ============================================================================
  # RECURRING RULES (FV-011 / FV-020)
  # ============================================================================

  def list_recurring_rules(user_id) do
    Repo.all(
      from(r in RecurringRule,
        where: r.user_id == ^user_id,
        order_by: [asc: r.day_of_month, asc: r.description],
        preload: [amount_changes: ^ordered_amount_changes_query()]
      )
    )
  end

  def get_recurring_rule(user_id, id) do
    if valid_uuid?(id) do
      Repo.one(
        from(r in RecurringRule,
          where: r.user_id == ^user_id and r.id == ^id,
          preload: [amount_changes: ^ordered_amount_changes_query()]
        )
      )
    end
  end

  def create_recurring_rule(user_id, attrs) do
    params = stringify_keys(attrs)

    with :ok <-
           verify_fk(Finance.get_category(user_id, params["category_id"]), params["category_id"]),
         :ok <-
           verify_fk(Finance.get_account(user_id, params["account_id"]), params["account_id"]),
         :ok <-
           verify_fk(
             Finance.get_credit_card(user_id, params["credit_card_id"]),
             params["credit_card_id"]
           ),
         {:ok, rule} <-
           %RecurringRule{}
           |> RecurringRule.changeset(Map.put(params, "user_id", user_id))
           |> Repo.insert() do
      {:ok, Repo.preload(rule, amount_changes: ordered_amount_changes_query())}
    end
  end

  def update_recurring_rule(user_id, id, attrs) do
    raw_params = Map.delete(stringify_keys(attrs), "user_id")

    with %RecurringRule{} = rule <- get_recurring_rule(user_id, id),
         params <- normalize_recurring_source(raw_params, rule),
         :ok <-
           verify_fk(Finance.get_category(user_id, params["category_id"]), params["category_id"]),
         :ok <-
           verify_fk(Finance.get_account(user_id, params["account_id"]), params["account_id"]),
         :ok <-
           verify_fk(
             Finance.get_credit_card(user_id, params["credit_card_id"]),
             params["credit_card_id"]
           ),
         {:ok, updated} <-
           rule
           |> RecurringRule.changeset(params)
           |> Repo.update() do
      {:ok, Repo.preload(updated, amount_changes: ordered_amount_changes_query())}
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
  # RECURRING RULE AMOUNT CHANGES (FV-020)
  # ============================================================================

  def list_recurring_rule_amount_changes(user_id, rule_id) do
    case get_recurring_rule(user_id, rule_id) do
      nil -> {:error, :not_found}
      %RecurringRule{amount_changes: changes} -> {:ok, changes}
    end
  end

  def get_recurring_rule_amount_change(user_id, rule_id, change_id) do
    if valid_uuid?(rule_id) and valid_uuid?(change_id) do
      Repo.one(
        from(c in RecurringRuleAmountChange,
          where:
            c.user_id == ^user_id and
              c.recurring_rule_id == ^rule_id and
              c.id == ^change_id
        )
      )
    end
  end

  def create_recurring_rule_amount_change(user_id, rule_id, attrs) do
    params =
      attrs
      |> stringify_keys()
      |> normalize_effective_from()
      |> Map.put("user_id", user_id)
      |> Map.put("recurring_rule_id", rule_id)

    case get_recurring_rule(user_id, rule_id) do
      nil ->
        {:error, :not_found}

      %RecurringRule{} = rule ->
        %RecurringRuleAmountChange{}
        |> RecurringRuleAmountChange.changeset(params, rule)
        |> Repo.insert()
    end
  end

  def update_recurring_rule_amount_change(user_id, rule_id, change_id, attrs) do
    params =
      attrs
      |> stringify_keys()
      |> Map.drop(["user_id", "recurring_rule_id"])
      |> normalize_effective_from()

    with %RecurringRule{} = rule <- get_recurring_rule(user_id, rule_id),
         %RecurringRuleAmountChange{} = change <-
           get_recurring_rule_amount_change(user_id, rule_id, change_id) do
      change
      |> RecurringRuleAmountChange.changeset(params, rule)
      |> Repo.update()
    else
      nil -> {:error, :not_found}
    end
  end

  def delete_recurring_rule_amount_change(user_id, rule_id, change_id) do
    case get_recurring_rule_amount_change(user_id, rule_id, change_id) do
      nil -> {:error, :not_found}
      %RecurringRuleAmountChange{} = change -> Repo.delete(change)
    end
  end

  def materialize_recurring_rules(user_id, attrs \\ %{}) do
    params = stringify_keys(attrs)
    month_key = params["month"] || Billing.current_month_key()
    status = if params["status"] in ~w(cleared pending), do: params["status"], else: "cleared"
    rule_id = params["rule_id"]

    with {:ok, start_date} <- Date.from_iso8601("#{month_key}-01") do
      end_date = Date.end_of_month(start_date)

      rules =
        case rule_id do
          nil ->
            Repo.all(
              from(r in RecurringRule,
                where: r.user_id == ^user_id and r.active == true,
                order_by: [asc: r.day_of_month, asc: r.description],
                preload: [amount_changes: ^ordered_amount_changes_query()]
              )
            )

          id ->
            case get_recurring_rule(user_id, id) do
              nil -> :not_found
              %RecurringRule{} = r -> [r]
            end
        end

      if rules == :not_found do
        {:error, :not_found}
      else
        existing_rule_ids =
          Repo.all(
            from(t in Transaction,
              where:
                t.user_id == ^user_id and
                  not is_nil(t.recurring_rule_id) and
                  (t.billing_month == ^month_key or
                     (t.occurred_on >= ^start_date and t.occurred_on <= ^end_date)),
              select: t.recurring_rule_id
            )
          )
          |> MapSet.new()

        result =
          if rule_id do
            materialize_single_rule(
              user_id,
              hd(rules),
              existing_rule_ids,
              month_key,
              start_date,
              end_date,
              status,
              params
            )
          else
            {created, skipped} =
              Enum.reduce(rules, {[], 0}, fn rule, {acc_created, acc_skipped} ->
                if MapSet.member?(existing_rule_ids, rule.id) do
                  {acc_created, acc_skipped + 1}
                else
                  tx_params =
                    build_materialize_tx_params(rule, month_key, start_date, end_date, status, %{})

                  case Finance.create_transaction(user_id, tx_params) do
                    {:ok, tx} -> {[tx | acc_created], acc_skipped}
                    {:error, _} -> {acc_created, acc_skipped + 1}
                  end
                end
              end)

            {:ok,
             %{
               month: month_key,
               created: length(created),
               skipped: skipped,
               transactions: Enum.reverse(created)
             }}
          end

        result
      end
    else
      _ -> {:error, :invalid_month}
    end
  end

  # ============================================================================
  # FINANCIAL GOALS (FV-012)
  # ============================================================================

  def list_goals(user_id) do
    Repo.all(
      from(g in FinancialGoal,
        where: g.user_id == ^user_id,
        order_by: [asc: g.deadline]
      )
    )
    |> Enum.map(&enrich_goal/1)
  end

  def get_goal(user_id, id) do
    if valid_uuid?(id) do
      Repo.one(from(g in FinancialGoal, where: g.user_id == ^user_id and g.id == ^id))
    end
  end

  def create_goal(user_id, attrs) do
    params = stringify_keys(attrs)

    with :ok <-
           verify_fk(
             Finance.get_account(user_id, params["linked_account_id"]),
             params["linked_account_id"]
           ) do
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
         :ok <-
           verify_fk(
             Finance.get_account(user_id, params["linked_account_id"]),
             params["linked_account_id"]
           ) do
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

  defp materialize_single_rule(
         user_id,
         rule,
         existing_rule_ids,
         month_key,
         start_date,
         end_date,
         status,
         params
       ) do
    if MapSet.member?(existing_rule_ids, rule.id) do
      {:ok, %{month: month_key, created: 0, skipped: 1, transactions: []}}
    else
      tx_params =
        build_materialize_tx_params(rule, month_key, start_date, end_date, status, params)

      case Finance.create_transaction(user_id, tx_params) do
        {:ok, tx} ->
          {:ok, %{month: month_key, created: 1, skipped: 0, transactions: [tx]}}

        {:error, reason} ->
          {:error, reason}
      end
    end
  end

  defp build_materialize_tx_params(rule, month_key, start_date, end_date, status, params) do
    day = min(rule.day_of_month, end_date.day)
    default_date = Date.new!(start_date.year, start_date.month, day)
    occurred_on_str = blank_to_nil(params["occurred_on"]) || Date.to_iso8601(default_date)

    effective_date =
      case Date.from_iso8601(occurred_on_str) do
        {:ok, d} -> d
        _ -> default_date
      end

    default_amount = RecurringRule.effective_amount_cents(rule, effective_date)

    description =
      case blank_to_nil(params["description"]) do
        nil -> rule.description
        val -> String.trim(val)
      end

    amount_cents =
      if Map.has_key?(params, "amount_cents") and not is_nil(params["amount_cents"]) do
        params["amount_cents"]
      else
        default_amount
      end

    category_id = blank_to_nil(params["category_id"]) || rule.category_id

    override_account_id = blank_to_nil(params["account_id"])
    override_card_id = blank_to_nil(params["credit_card_id"])

    {account_id, credit_card_id} =
      cond do
        not is_nil(override_card_id) and rule.type == "expense" ->
          {nil, override_card_id}

        not is_nil(override_account_id) ->
          {override_account_id, nil}

        true ->
          {rule.account_id, rule.credit_card_id}
      end

    billing_month =
      if credit_card_id do
        blank_to_nil(params["billing_month"]) || month_key
      else
        nil
      end

    %{
      "description" => description,
      "amount_cents" => amount_cents,
      "type" => rule.type,
      "status" => status,
      "occurred_on" => occurred_on_str,
      "category_id" => category_id,
      "account_id" => account_id,
      "credit_card_id" => credit_card_id,
      "billing_month" => billing_month,
      "recurring_rule_id" => rule.id
    }
  end

  defp normalize_recurring_source(params, %RecurringRule{} = rule) do
    params =
      params
      |> normalize_blank_fk("account_id")
      |> normalize_blank_fk("credit_card_id")

    effective_type = params["type"] || rule.type

    cond do
      effective_type == "income" ->
        Map.put(params, "credit_card_id", nil)

      not is_nil(params["credit_card_id"]) ->
        Map.put(params, "account_id", nil)

      not is_nil(params["account_id"]) ->
        Map.put(params, "credit_card_id", nil)

      true ->
        params
    end
  end

  defp normalize_blank_fk(params, key) do
    if Map.has_key?(params, key) do
      Map.put(params, key, blank_to_nil(params[key]))
    else
      params
    end
  end

  defp blank_to_nil(nil), do: nil
  defp blank_to_nil(""), do: nil
  defp blank_to_nil(val) when is_binary(val), do: if(String.trim(val) == "", do: nil, else: val)
  defp blank_to_nil(val), do: val

  defp ordered_amount_changes_query do
    from(c in RecurringRuleAmountChange, order_by: [asc: c.effective_from])
  end

  defp normalize_effective_from(%{"effective_from" => val} = params) when is_binary(val) do
    trimmed = String.trim(val)

    normalized =
      if Regex.match?(~r/^\d{4}-\d{2}$/, trimmed) do
        "#{trimmed}-01"
      else
        trimmed
      end

    Map.put(params, "effective_from", normalized)
  end

  defp normalize_effective_from(params), do: params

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
