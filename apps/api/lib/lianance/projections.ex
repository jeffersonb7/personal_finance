defmodule Lianance.Projections do
  @moduledoc """
  Projections, What-If Scenarios, Ephemeral Purchase Preview, and Historical Balance Snapshots Context:
  - FV-013: Daily Short-Term Cash Flow Projection (30/60/90d) with Event Traceability
  - FV-014: Long-Term Monthly Net Worth Projection (12..60m) with Compound Return & Inflation
  - FV-015: Persisted What-If Scenarios CRUD
  - FV-016: Idempotent Balance Snapshots (daily upsert per user)
  - FV-021: Stateless Read-Only Purchase Preview Simulation (zero DB writes)
  """

  import Ecto.Query
  alias Lianance.Repo
  alias Lianance.Accounts.User
  alias Lianance.Finance

  alias Lianance.Finance.{
    Billing,
    CreditCard,
    CreditCardBillPayment,
    RecurringRule,
    RecurringRuleAmountChange,
    Transaction
  }

  alias Lianance.Planning.FinancialGoal
  alias Lianance.Projections.{BalanceSnapshot, Scenario}

  # ============================================================================
  # PERSISTED WHAT-IF SCENARIOS (FV-015)
  # ============================================================================

  def list_scenarios(user_id) do
    Repo.all(
      from(s in Scenario,
        where: s.user_id == ^user_id,
        order_by: [desc: s.inserted_at]
      )
    )
  end

  def get_scenario(user_id, id) do
    if is_binary(id) and byte_size(id) == 36 and match?({:ok, _}, Ecto.UUID.cast(id)) do
      Repo.one(from(s in Scenario, where: s.user_id == ^user_id and s.id == ^id))
    end
  end

  def create_scenario(user_id, attrs) do
    %Scenario{}
    |> Scenario.changeset(Map.put(stringify_keys(attrs), "user_id", user_id))
    |> Repo.insert()
  end

  def update_scenario(user_id, id, attrs) do
    case get_scenario(user_id, id) do
      nil ->
        {:error, :not_found}

      %Scenario{} = scenario ->
        scenario
        |> Scenario.changeset(Map.delete(stringify_keys(attrs), "user_id"))
        |> Repo.update()
    end
  end

  def delete_scenario(user_id, id) do
    case get_scenario(user_id, id) do
      nil -> {:error, :not_found}
      %Scenario{} = scenario -> Repo.delete(scenario)
    end
  end

  def default_scenario do
    %Scenario{
      name: "Cenário Base",
      income_delta_bps: 0,
      variable_expense_cut_bps: 0,
      extra_monthly_investment_cents: 0,
      annual_investment_return_bps: 1125,
      annual_inflation_bps: 450,
      one_time_event_amount_cents: 0,
      one_time_event_month_offset: 2,
      one_time_event_label: "Evento extraordinário",
      income_pause_months: 0
    }
  end

  # ============================================================================
  # SHORT-TERM DAILY PROJECTION (FV-013)
  # ============================================================================

  def short_term_projection(user_id, opts \\ []) do
    days = Keyword.get(opts, :days, 30) |> min(180) |> max(7)
    ref_date = Keyword.get(opts, :reference_date, Date.utc_today())
    scenario = resolve_scenario(user_id, Keyword.get(opts, :scenario))

    user = Repo.get!(User, user_id)
    summary = Finance.accounts_summary(user_id)
    start_liquid = summary.liquid_balance_cents

    cards =
      Repo.all(from(c in CreditCard, where: c.user_id == ^user_id and is_nil(c.archived_at)))

    rules = list_active_recurring_rules(user_id)

    end_date = Date.add(ref_date, days)

    pending_txs =
      Repo.all(
        from(t in Transaction,
          where:
            t.user_id == ^user_id and
              t.status == "pending" and
              is_nil(t.credit_card_id) and
              t.occurred_on > ^ref_date and
              t.occurred_on <= ^end_date
        )
      )
      |> Enum.group_by(& &1.occurred_on)

    card_bills_by_key = load_card_bills_map(user_id)
    avg_daily_var_cents = compute_average_daily_variable_cents(user_id, rules, ref_date)

    {points, _} =
      Enum.map_reduce(1..days, {start_liquid, start_liquid}, fn i, {base_bal, scen_bal} ->
        d = Date.add(ref_date, i)
        month_key = Billing.format_month(d.year, d.month)
        months_elapsed = div(i, 30)

        # 1. Pending actuals
        {p_in, p_out, p_events} =
          pending_txs
          |> Map.get(d, [])
          |> Enum.reduce({0, 0, []}, fn tx, {acc_in, acc_out, evs} ->
            case tx.type do
              "income" ->
                ev = %{
                  description: tx.description,
                  amount_cents: tx.amount_cents,
                  source: "pending"
                }

                {acc_in + tx.amount_cents, acc_out, [ev | evs]}

              "expense" ->
                ev = %{
                  description: tx.description,
                  amount_cents: -tx.amount_cents,
                  source: "pending"
                }

                {acc_in, acc_out + tx.amount_cents, [ev | evs]}

              _ ->
                {acc_in, acc_out, evs}
            end
          end)

        # 2. Recurring rules (account direct)
        {r_base_in, r_base_out, r_scen_in, r_scen_out, r_events} =
          rules
          |> Enum.filter(&(is_nil(&1.credit_card_id) and rule_triggers_on_date?(&1, d)))
          |> Enum.reduce({0, 0, 0, 0, []}, fn rule, {bi, bo, si, so, evs} ->
            eff_amount = RecurringRule.effective_amount_cents(rule, d)

            if rule.type == "income" do
              paused =
                scenario.income_pause_months > 0 and months_elapsed < scenario.income_pause_months

              adj =
                if paused,
                  do: 0,
                  else: round(eff_amount * (1.0 + scenario.income_delta_bps / 10_000.0))

              ev = %{description: rule.description, amount_cents: eff_amount, source: "recurring"}
              {bi + eff_amount, bo, si + adj, so, [ev | evs]}
            else
              adj =
                if rule.is_fixed,
                  do: eff_amount,
                  else: round(eff_amount * (1.0 - scenario.variable_expense_cut_bps / 10_000.0))

              ev = %{
                description: rule.description,
                amount_cents: -eff_amount,
                source: "recurring"
              }

              {bi, bo + eff_amount, si, so + adj, [ev | evs]}
            end
          end)

        # 3. Credit card bill due dates
        last_day_of_month = Date.days_in_month(d)

        {c_base_out, c_scen_out, c_events} =
          cards
          |> Enum.filter(&(min(&1.due_day, last_day_of_month) == d.day))
          |> Enum.reduce({0, 0, []}, fn card, {bo, so, evs} ->
            actual_bill = Map.get(card_bills_by_key, {card.id, month_key}, 0)

            recurring_card =
              rules
              |> Enum.filter(&(&1.credit_card_id == card.id and &1.type == "expense"))
              |> Enum.reduce(0, fn r, acc ->
                occ_date = RecurringRule.occurrence_date_in_month(r, d.year, d.month)
                acc + RecurringRule.effective_amount_cents(r, occ_date)
              end)

            total_bill =
              if actual_bill > 0, do: max(actual_bill, recurring_card), else: recurring_card

            if total_bill > 0 do
              scen_bill =
                round(total_bill * (1.0 - scenario.variable_expense_cut_bps * 0.4 / 10_000.0))

              ev = %{
                description: "Fatura #{card.name}",
                amount_cents: -total_bill,
                source: "card_bill"
              }

              {bo + total_bill, so + scen_bill, [ev | evs]}
            else
              {bo, so, evs}
            end
          end)

        # 4. Daily variable baseline
        var_scen_out =
          round(avg_daily_var_cents * (1.0 - scenario.variable_expense_cut_bps / 10_000.0))

        # 5. Scenario one-time event & extra investment
        target_day = scenario.one_time_event_month_offset * 30 + 15

        {ot_in, ot_out, ot_events} =
          if scenario.one_time_event_amount_cents != 0 and i == target_day do
            ev = %{
              description: "[Cenário] #{scenario.one_time_event_label}",
              amount_cents: scenario.one_time_event_amount_cents,
              source: "scenario"
            }

            if scenario.one_time_event_amount_cents > 0 do
              {scenario.one_time_event_amount_cents, 0, [ev]}
            else
              {0, abs(scenario.one_time_event_amount_cents), [ev]}
            end
          else
            {0, 0, []}
          end

        {ex_out, ex_events} =
          if scenario.extra_monthly_investment_cents > 0 and d.day == 10 do
            ev = %{
              description: "[Cenário] Aporte extra em investimentos",
              amount_cents: -scenario.extra_monthly_investment_cents,
              source: "scenario"
            }

            {scenario.extra_monthly_investment_cents, [ev]}
          else
            {0, []}
          end

        base_in = p_in + r_base_in
        base_out = p_out + r_base_out + c_base_out + avg_daily_var_cents
        scen_in = p_in + r_scen_in + ot_in
        scen_out = p_out + r_scen_out + c_scen_out + var_scen_out + ot_out + ex_out

        new_base = base_bal + base_in - base_out
        new_scen = scen_bal + scen_in - scen_out

        point = %{
          date: Date.to_iso8601(d),
          inflow_cents: base_in,
          outflow_cents: base_out,
          baseline_balance_cents: new_base,
          scenario_balance_cents: new_scen,
          events: Enum.reverse(p_events ++ r_events ++ c_events ++ ot_events ++ ex_events)
        }

        {point, {new_base, new_scen}}
      end)

    min_point = Enum.min_by(points, & &1.baseline_balance_cents, fn -> nil end)

    %{
      days: days,
      starting_liquid_balance_cents: start_liquid,
      safety_threshold_cents: user.safety_threshold_cents,
      liquidity_alert:
        min_point != nil and min_point.baseline_balance_cents < user.safety_threshold_cents,
      min_balance_point: min_point,
      points: points
    }
  end

  # ============================================================================
  # LONG-TERM MONTHLY NET WORTH PROJECTION (FV-014)
  # ============================================================================

  def long_term_projection(user_id, opts \\ []) do
    months = Keyword.get(opts, :months, 36) |> min(120) |> max(3)
    ref_date = Keyword.get(opts, :reference_date, Date.utc_today())
    scenario = resolve_scenario(user_id, Keyword.get(opts, :scenario))

    accounts = Finance.list_accounts(user_id)
    rules = list_active_recurring_rules(user_id)
    goals = Repo.all(from(g in FinancialGoal, where: g.user_id == ^user_id))

    cards =
      Repo.all(from(c in CreditCard, where: c.user_id == ^user_id and is_nil(c.archived_at)))

    card_bills_by_key = load_card_bills_map(user_id)

    start_cash =
      accounts
      |> Enum.filter(&(&1.include_in_liquidity and &1.type != "debt"))
      |> Enum.reduce(0, &(&1.balance_cents + &2))

    start_inv =
      accounts
      |> Enum.filter(
        &(&1.type == "investment" or (&1.type == "savings" and not &1.include_in_liquidity))
      )
      |> Enum.reduce(0, &(&1.balance_cents + &2))

    debt_cents =
      accounts
      |> Enum.filter(&(&1.type == "debt"))
      |> Enum.reduce(0, &(abs(&1.balance_cents) + &2))

    avg_daily_var = compute_average_daily_variable_cents(user_id, rules, ref_date)

    monthly_goal_contrib = Enum.reduce(goals, 0, &(&1.monthly_contribution_cents + &2))

    base_monthly_rate = :math.pow(1.0 + 0.10, 1.0 / 12.0) - 1.0

    scen_monthly_rate =
      :math.pow(1.0 + scenario.annual_investment_return_bps / 10_000.0, 1.0 / 12.0) - 1.0

    monthly_inflation =
      :math.pow(1.0 + scenario.annual_inflation_bps / 10_000.0, 1.0 / 12.0) - 1.0

    start_month_key = Billing.format_month(ref_date.year, ref_date.month)

    {points, _} =
      Enum.map_reduce(
        1..months,
        {start_cash * 1.0, start_inv * 1.0, start_cash * 1.0, start_inv * 1.0},
        fn m, {bc, bi, sc, si} ->
          month_key = Billing.add_months(start_month_key, m)
          {year, month} = parse_month_key(month_key)
          infl_factor = :math.pow(1.0 + monthly_inflation, m)

          monthly_income =
            rules
            |> Enum.filter(&(&1.type == "income"))
            |> Enum.reduce(0, &(monthly_equivalent_for_month(&1, year, month) + &2))

          monthly_fixed_exp =
            rules
            |> Enum.filter(&(&1.type == "expense" and &1.is_fixed))
            |> Enum.reduce(0, &(monthly_equivalent_for_month(&1, year, month) + &2))

          monthly_var_recurring =
            rules
            |> Enum.filter(&(&1.type == "expense" and not &1.is_fixed))
            |> Enum.reduce(0, &(monthly_equivalent_for_month(&1, year, month) + &2))

          monthly_var_baseline = monthly_var_recurring + avg_daily_var * 30

          card_bill =
            Enum.reduce(cards, 0, fn c, acc ->
              acc + Map.get(card_bills_by_key, {c.id, month_key}, 0)
            end)

          base_exp =
            monthly_fixed_exp * infl_factor + monthly_var_baseline * infl_factor + card_bill

          base_surplus = monthly_income - base_exp
          base_auto_inv = min(max(0.0, base_surplus), monthly_goal_contrib * 1.0)

          new_bc = bc + base_surplus - base_auto_inv
          new_bi = bi * (1.0 + base_monthly_rate) + base_auto_inv

          paused = scenario.income_pause_months > 0 and m <= scenario.income_pause_months

          scen_inc =
            if paused,
              do: 0.0,
              else: monthly_income * (1.0 + scenario.income_delta_bps / 10_000.0)

          scen_exp =
            monthly_fixed_exp * infl_factor +
              monthly_var_baseline * (1.0 - scenario.variable_expense_cut_bps / 10_000.0) *
                infl_factor +
              card_bill

          one_time =
            if scenario.one_time_event_amount_cents != 0 and
                 m == scenario.one_time_event_month_offset,
               do: scenario.one_time_event_amount_cents * 1.0,
               else: 0.0

          scen_surplus = scen_inc - scen_exp + one_time
          scen_inv_contrib = max(0.0, base_auto_inv + scenario.extra_monthly_investment_cents)

          new_sc = sc + scen_surplus - scen_inv_contrib
          new_si = si * (1.0 + scen_monthly_rate) + scen_inv_contrib

          point = %{
            month: month_key,
            baseline_cash_cents: round(new_bc),
            baseline_investments_cents: round(new_bi),
            baseline_net_worth_cents: round(new_bc + new_bi - debt_cents),
            scenario_cash_cents: round(new_sc),
            scenario_investments_cents: round(new_si),
            scenario_net_worth_cents: round(new_sc + new_si - debt_cents),
            projected_income_cents: round(monthly_income),
            projected_expenses_cents: round(base_exp),
            card_bill_cents: card_bill
          }

          {point, {new_bc, new_bi, new_sc, new_si}}
        end
      )

    %{
      months: months,
      points: points
    }
  end

  # ============================================================================
  # EPHEMERAL PURCHASE PREVIEW SIMULATION (FV-021 — 100% READ-ONLY)
  # ============================================================================

  @doc """
  Simulates the multi-month cash flow and credit card invoice/limit impact of a
  hypothetical purchase strictly in memory without writing anything to the database.
  """
  def preview_purchase(user_id, params) when is_map(params) do
    p = stringify_keys(params)

    with {:ok, validated} <- validate_preview_purchase_params(user_id, p) do
      {:ok, run_purchase_preview(user_id, validated)}
    end
  end

  def preview_purchase(_user_id, _params) do
    {:error, {:validation, %{payload: ["formato inválido"]}}}
  end

  defp validate_preview_purchase_params(user_id, p) do
    errors = %{}

    {ref_date, errors} =
      parse_optional_date(p["reference_date"], Date.utc_today(), :reference_date, errors)

    {purchase_date, errors} =
      parse_optional_date(p["purchase_date"], ref_date, :purchase_date, errors)

    {amount_cents, errors} =
      case parse_int_strict(p["amount_cents"]) do
        {:ok, n} when n > 0 -> {n, errors}
        _ -> {nil, add_field_error(errors, :amount_cents, "deve ser maior que zero")}
      end

    {months, errors} =
      case p["months"] do
        nil ->
          {6, errors}

        raw ->
          case parse_int_strict(raw) do
            {:ok, n} when n >= 1 and n <= 60 -> {n, errors}
            _ -> {nil, add_field_error(errors, :months, "deve estar entre 1 e 60 meses")}
          end
      end

    {payment_method, errors} =
      case resolve_payment_method(p) do
        {:ok, method} ->
          {method, errors}

        :error ->
          {nil, add_field_error(errors, :payment_method, "deve ser 'account' ou 'credit_card'")}
      end

    {installments, errors} =
      case p["installments"] do
        nil ->
          {1, errors}

        raw ->
          case parse_int_strict(raw) do
            {:ok, n} when n >= 1 and n <= 48 ->
              if payment_method == "account" and n > 1 do
                {nil,
                 add_field_error(
                   errors,
                   :installments,
                   "compras à vista em conta aceitam apenas 1 parcela"
                 )}
              else
                {n, errors}
              end

            _ ->
              {nil, add_field_error(errors, :installments, "deve ser um inteiro entre 1 e 48")}
          end
      end

    {account, card, errors} =
      case payment_method do
        "account" ->
          case Finance.get_account(user_id, p["account_id"]) do
            %{archived_at: nil} = acc -> {acc, nil, errors}
            _ -> {nil, nil, add_field_error(errors, :account_id, "conta bancária não encontrada")}
          end

        "credit_card" ->
          case Finance.get_credit_card(user_id, p["credit_card_id"]) do
            %{archived_at: nil} = cc ->
              {nil, cc, errors}

            _ ->
              {nil, nil,
               add_field_error(errors, :credit_card_id, "cartão de crédito não encontrado")}
          end

        _ ->
          {nil, nil, errors}
      end

    description =
      case p["description"] do
        d when is_binary(d) ->
          trimmed = String.trim(d)
          if trimmed == "", do: "Compra simulada", else: String.slice(trimmed, 0, 140)

        _ ->
          "Compra simulada"
      end

    if map_size(errors) > 0 do
      {:error, {:validation, errors}}
    else
      {:ok,
       %{
         description: description,
         amount_cents: amount_cents,
         purchase_date: purchase_date,
         reference_date: ref_date,
         payment_method: payment_method,
         account: account,
         card: card,
         installments: installments,
         months: months
       }}
    end
  end

  defp run_purchase_preview(user_id, input) do
    user = Repo.get!(User, user_id)
    accounts = Finance.list_accounts(user_id)
    rules = list_active_recurring_rules(user_id)
    goals = Repo.all(from(g in FinancialGoal, where: g.user_id == ^user_id))

    cards =
      Repo.all(from(c in CreditCard, where: c.user_id == ^user_id and is_nil(c.archived_at)))

    card_bills_by_key = load_card_bills_map(user_id)

    start_cash =
      accounts
      |> Enum.filter(&(&1.include_in_liquidity and &1.type != "debt"))
      |> Enum.reduce(0, &(&1.balance_cents + &2))

    avg_daily_var = compute_average_daily_variable_cents(user_id, rules, input.reference_date)
    monthly_goal_contrib = Enum.reduce(goals, 0, &(&1.monthly_contribution_cents + &2))

    scenario = default_scenario()

    monthly_inflation =
      :math.pow(1.0 + scenario.annual_inflation_bps / 10_000.0, 1.0 / 12.0) - 1.0

    start_month_key = Billing.format_month(input.reference_date.year, input.reference_date.month)

    {first_billing_month, purchase_impact_by_month, credit_card_impact} =
      build_purchase_schedule(user_id, input, start_month_key, card_bills_by_key)

    {points, _} =
      Enum.map_reduce(0..(input.months - 1), {start_cash * 1.0, start_cash * 1.0}, fn m,
                                                                                      {bc, sc} ->
        month_key = Billing.add_months(start_month_key, m)
        {year, month} = parse_month_key(month_key)

        all_cards_bill =
          Enum.reduce(cards, 0, fn c, acc ->
            acc + Map.get(card_bills_by_key, {c.id, month_key}, 0)
          end)

        purchase_impact = Map.get(purchase_impact_by_month, month_key, 0)

        {new_bc, new_sc} =
          if m == 0 do
            {bc, sc - purchase_impact}
          else
            infl_factor = :math.pow(1.0 + monthly_inflation, m)

            monthly_income =
              rules
              |> Enum.filter(&(&1.type == "income"))
              |> Enum.reduce(0, &(monthly_equivalent_for_month(&1, year, month) + &2))

            monthly_fixed_exp =
              rules
              |> Enum.filter(&(&1.type == "expense" and &1.is_fixed))
              |> Enum.reduce(0, &(monthly_equivalent_for_month(&1, year, month) + &2))

            monthly_var_recurring =
              rules
              |> Enum.filter(&(&1.type == "expense" and not &1.is_fixed))
              |> Enum.reduce(0, &(monthly_equivalent_for_month(&1, year, month) + &2))

            monthly_var_baseline = monthly_var_recurring + avg_daily_var * 30

            base_exp =
              monthly_fixed_exp * infl_factor + monthly_var_baseline * infl_factor +
                all_cards_bill

            base_surplus = monthly_income - base_exp
            base_auto_inv = min(max(0.0, base_surplus), monthly_goal_contrib * 1.0)
            net_base_change = base_surplus - base_auto_inv

            {bc + net_base_change, sc + net_base_change - purchase_impact}
          end

        base_bal = round(new_bc)
        sim_bal = round(new_sc)

        {base_card_bill, sim_card_bill} =
          case input.card do
            %CreditCard{id: cid} ->
              existing = Map.get(card_bills_by_key, {cid, month_key}, 0)
              {existing, existing + purchase_impact}

            nil ->
              {all_cards_bill, all_cards_bill}
          end

        point = %{
          month: month_key,
          baseline_balance_cents: base_bal,
          simulated_balance_cents: sim_bal,
          delta_cents: sim_bal - base_bal,
          monthly_purchase_impact_cents: purchase_impact,
          baseline_card_bill_cents: base_card_bill,
          simulated_card_bill_cents: sim_card_bill,
          is_negative: sim_bal < 0,
          is_below_safety_threshold: sim_bal < user.safety_threshold_cents
        }

        {point, {new_bc, new_sc}}
      end)

    last_point = List.last(points)
    min_base = Enum.min_by(points, & &1.baseline_balance_cents)
    min_sim = Enum.min_by(points, & &1.simulated_balance_cents)
    first_neg = Enum.find(points, & &1.is_negative)
    first_below = Enum.find(points, & &1.is_below_safety_threshold)

    goes_negative = first_neg != nil
    below_safety = first_below != nil
    exceeds_limit = credit_card_impact != nil and credit_card_impact.exceeds_limit

    status =
      cond do
        goes_negative -> "danger"
        below_safety or exceeds_limit -> "warning"
        true -> "safe"
      end

    %{
      purchase: %{
        description: input.description,
        amount_cents: input.amount_cents,
        purchase_date: Date.to_iso8601(input.purchase_date),
        payment_method: input.payment_method,
        account_id: input.account && input.account.id,
        account_name: input.account && input.account.name,
        credit_card_id: input.card && input.card.id,
        credit_card_name: input.card && input.card.name,
        installments: input.installments,
        first_billing_month: first_billing_month
      },
      horizon_months: input.months,
      safety_threshold_cents: user.safety_threshold_cents,
      starting_liquid_balance_cents: start_cash,
      summary: %{
        ending_baseline_balance_cents: last_point.baseline_balance_cents,
        ending_simulated_balance_cents: last_point.simulated_balance_cents,
        final_delta_cents: last_point.delta_cents,
        min_baseline_balance_cents: min_base.baseline_balance_cents,
        min_baseline_month: min_base.month,
        min_simulated_balance_cents: min_sim.simulated_balance_cents,
        min_simulated_month: min_sim.month,
        goes_negative: goes_negative,
        below_safety_threshold: below_safety,
        first_negative_month: first_neg && first_neg.month,
        first_below_safety_month: first_below && first_below.month,
        status: status
      },
      credit_card_impact: credit_card_impact,
      points: points
    }
  end

  defp build_purchase_schedule(
         _user_id,
         %{payment_method: "account"} = input,
         start_month_key,
         _card_bills_by_key
       ) do
    purchase_month = Billing.format_month(input.purchase_date.year, input.purchase_date.month)

    effective_month =
      if purchase_month < start_month_key, do: start_month_key, else: purchase_month

    {nil, %{effective_month => input.amount_cents}, nil}
  end

  defp build_purchase_schedule(
         user_id,
         %{payment_method: "credit_card", card: card} = input,
         start_month_key,
         card_bills_by_key
       ) do
    first_billing =
      Billing.compute_billing_month(input.purchase_date, card.closing_day, card.due_day)

    splits = Billing.split_installment_cents(input.amount_cents, input.installments)

    installments_schedule =
      splits
      |> Enum.with_index(1)
      |> Enum.map(fn {amt, idx} ->
        b_month = Billing.add_months(first_billing, idx - 1)
        existing_invoice = Map.get(card_bills_by_key, {card.id, b_month}, 0)

        %{
          installment_number: idx,
          total_installments: input.installments,
          billing_month: b_month,
          amount_cents: amt,
          baseline_invoice_cents: existing_invoice,
          simulated_invoice_cents: existing_invoice + amt
        }
      end)

    impact_by_month =
      Enum.reduce(installments_schedule, %{}, fn inst, acc ->
        target_month =
          if inst.billing_month < start_month_key, do: start_month_key, else: inst.billing_month

        Map.update(acc, target_month, inst.amount_cents, &(&1 + inst.amount_cents))
      end)

    used_before =
      Repo.one(
        from(t in Transaction,
          where:
            t.user_id == ^user_id and
              t.credit_card_id == ^card.id and
              t.type == "expense" and
              t.billing_month >= ^start_month_key,
          select: coalesce(sum(t.amount_cents), 0)
        )
      )
      |> to_int()

    used_after = used_before + input.amount_cents

    card_impact = %{
      credit_card_id: card.id,
      credit_card_name: card.name,
      closing_day: card.closing_day,
      due_day: card.due_day,
      limit_cents: card.limit_cents,
      used_limit_before_cents: used_before,
      used_limit_after_cents: used_after,
      available_limit_before_cents: max(0, card.limit_cents - used_before),
      available_limit_after_cents: card.limit_cents - used_after,
      exceeds_limit: used_after > card.limit_cents,
      installments: installments_schedule
    }

    {first_billing, impact_by_month, card_impact}
  end

  defp resolve_payment_method(%{"payment_method" => m}) when m in ["account", "credit_card"],
    do: {:ok, m}

  defp resolve_payment_method(%{"payment_method" => m}) when not is_nil(m), do: :error

  defp resolve_payment_method(%{"credit_card_id" => id}) when is_binary(id) and id != "",
    do: {:ok, "credit_card"}

  defp resolve_payment_method(%{"account_id" => id}) when is_binary(id) and id != "",
    do: {:ok, "account"}

  defp resolve_payment_method(_), do: :error

  defp parse_int_strict(n) when is_integer(n), do: {:ok, n}

  defp parse_int_strict(str) when is_binary(str) do
    case Integer.parse(String.trim(str)) do
      {n, ""} -> {:ok, n}
      _ -> :error
    end
  end

  defp parse_int_strict(_), do: :error

  defp parse_optional_date(nil, default, _field, errors), do: {default, errors}
  defp parse_optional_date("", default, _field, errors), do: {default, errors}

  defp parse_optional_date(str, default, field, errors) when is_binary(str) do
    case Date.from_iso8601(String.trim(str)) do
      {:ok, d} ->
        {d, errors}

      {:error, _} ->
        {default, add_field_error(errors, field, "formato de data inválido (use AAAA-MM-DD)")}
    end
  end

  defp parse_optional_date(_other, default, field, errors) do
    {default, add_field_error(errors, field, "formato de data inválido (use AAAA-MM-DD)")}
  end

  defp add_field_error(errors, field, msg) do
    Map.update(errors, field, [msg], &(&1 ++ [msg]))
  end

  # ============================================================================
  # HISTORICAL BALANCE SNAPSHOTS (FV-016)
  # ============================================================================

  def capture_snapshot_for_user(user_id, snapshot_date \\ Date.utc_today()) do
    accounts = Finance.list_accounts(user_id)

    liquid =
      accounts
      |> Enum.filter(&(&1.include_in_liquidity and &1.type != "debt"))
      |> Enum.reduce(0, &(&1.balance_cents + &2))

    invested =
      accounts
      |> Enum.filter(
        &(&1.type == "investment" or (&1.type == "savings" and not &1.include_in_liquidity))
      )
      |> Enum.reduce(0, &(&1.balance_cents + &2))

    debt =
      accounts
      |> Enum.filter(&(&1.type == "debt"))
      |> Enum.reduce(0, &(abs(&1.balance_cents) + &2))

    net_worth =
      accounts
      |> Enum.reject(&(&1.type == "debt"))
      |> Enum.reduce(0, &(&1.balance_cents + &2))
      |> Kernel.-(debt)

    attrs = %{
      user_id: user_id,
      snapshot_date: snapshot_date,
      liquid_balance_cents: liquid,
      invested_balance_cents: invested,
      debt_balance_cents: debt,
      net_worth_cents: net_worth
    }

    %BalanceSnapshot{}
    |> BalanceSnapshot.changeset(attrs)
    |> Repo.insert(
      on_conflict:
        {:replace,
         [:liquid_balance_cents, :invested_balance_cents, :debt_balance_cents, :net_worth_cents]},
      conflict_target: [:user_id, :snapshot_date],
      returning: true
    )
  end

  def capture_all_user_snapshots(snapshot_date \\ Date.utc_today()) do
    User
    |> select([u], u.id)
    |> Repo.all()
    |> Enum.map(&capture_snapshot_for_user(&1, snapshot_date))
  end

  def list_snapshots(user_id, limit \\ 90) do
    Repo.all(
      from(s in BalanceSnapshot,
        where: s.user_id == ^user_id,
        order_by: [asc: s.snapshot_date],
        limit: ^limit
      )
    )
  end

  # ============================================================================
  # PRIVATE HELPERS
  # ============================================================================

  defp resolve_scenario(_user_id, %Scenario{} = s), do: s

  defp resolve_scenario(user_id, id) when is_binary(id) do
    get_scenario(user_id, id) || default_scenario()
  end

  defp resolve_scenario(_user_id, _), do: default_scenario()

  defp load_card_bills_map(user_id) do
    raw_bills =
      Repo.all(
        from(t in Transaction,
          where:
            t.user_id == ^user_id and
              not is_nil(t.credit_card_id) and
              t.type == "expense" and
              not is_nil(t.billing_month),
          group_by: [t.credit_card_id, t.billing_month],
          select: {{t.credit_card_id, t.billing_month}, coalesce(sum(t.amount_cents), 0)}
        )
      )
      |> Map.new(fn {k, sum} -> {k, to_int(sum)} end)

    paid_bills =
      Repo.all(
        from(p in CreditCardBillPayment,
          where: p.user_id == ^user_id,
          group_by: [p.credit_card_id, p.billing_month],
          select: {{p.credit_card_id, p.billing_month}, coalesce(sum(p.amount_cents), 0)}
        )
      )
      |> Map.new(fn {k, sum} -> {k, to_int(sum)} end)

    Map.new(raw_bills, fn {key, total_cents} ->
      paid_cents = Map.get(paid_bills, key, 0)
      {key, max(0, total_cents - paid_cents)}
    end)
  end

  defp compute_average_daily_variable_cents(user_id, rules, ref_date) do
    cutoff = Date.add(ref_date, -60)

    recurring_descs =
      rules
      |> Enum.map(&String.downcase(&1.description))
      |> MapSet.new()

    total =
      Repo.all(
        from(t in Transaction,
          where:
            t.user_id == ^user_id and
              t.type == "expense" and
              is_nil(t.credit_card_id) and
              t.occurred_on >= ^cutoff and
              t.occurred_on <= ^ref_date,
          select: {t.description, t.amount_cents}
        )
      )
      |> Enum.reject(fn {desc, _} -> MapSet.member?(recurring_descs, String.downcase(desc)) end)
      |> Enum.reduce(0, fn {_, amt}, acc -> acc + amt end)

    div(total, 60)
  end

  defp rule_triggers_on_date?(%RecurringRule{active: false}, _date), do: false

  defp rule_triggers_on_date?(%RecurringRule{} = rule, %Date{} = d) do
    if Date.compare(d, rule.start_date) == :lt or
         (rule.end_date != nil and Date.compare(d, rule.end_date) == :gt) do
      false
    else
      last_day = Date.days_in_month(d)
      target_day = min(rule.day_of_month, last_day)

      case rule.frequency do
        "monthly" -> d.day == target_day
        "yearly" -> d.month == rule.start_date.month and d.day == target_day
        "weekly" -> rem(Date.diff(d, rule.start_date), 7) == 0
        "biweekly" -> rem(Date.diff(d, rule.start_date), 14) == 0
        _ -> false
      end
    end
  end

  defp list_active_recurring_rules(user_id) do
    changes_query = from(c in RecurringRuleAmountChange, order_by: [asc: c.effective_from])

    Repo.all(
      from(r in RecurringRule,
        where: r.user_id == ^user_id and r.active == true,
        preload: [amount_changes: ^changes_query]
      )
    )
  end

  defp parse_month_key(month_key) do
    [y, m] = String.split(month_key, "-")
    {String.to_integer(y), String.to_integer(m)}
  end

  defp monthly_equivalent_for_month(%RecurringRule{} = rule, year, month) do
    occ_date = RecurringRule.occurrence_date_in_month(rule, year, month)
    amount = RecurringRule.effective_amount_cents(rule, occ_date)
    monthly_equivalent_amount(rule.frequency, amount)
  end

  defp monthly_equivalent_amount("yearly", a), do: div(a, 12)
  defp monthly_equivalent_amount("biweekly", a), do: a * 2
  defp monthly_equivalent_amount("weekly", a), do: a * 4
  defp monthly_equivalent_amount(_freq, a), do: a

  defp to_int(%Decimal{} = d), do: Decimal.to_integer(d)
  defp to_int(n) when is_integer(n), do: n
  defp to_int(_), do: 0

  defp stringify_keys(map) when is_map(map) do
    Map.new(map, fn
      {k, v} when is_atom(k) -> {Atom.to_string(k), v}
      {k, v} -> {k, v}
    end)
  end
end
