defmodule FinVistaWeb.ProtectedRouter do
  @moduledoc """
  Authenticated REST API v1 routes (strictly scoped to `conn.assigns.current_user`).
  Covers FV-003 through FV-017.
  """

  use Plug.Router
  alias FinVista.{Finance, Planning, Projections}
  alias FinVista.Finance.CSVImporter
  alias FinVistaWeb.JSON

  plug(FinVistaWeb.Plugs.Authenticate)
  plug(:match)
  plug(:dispatch)

  get "/auth/me" do
    JSON.send_json(conn, 200, %{data: JSON.user(conn.assigns.current_user)})
  end

  # ---- CATEGORIES & BUDGETS (FV-010) ----
  get "/categories" do
    cats = Finance.list_categories(conn.assigns.current_user.id)
    JSON.send_json(conn, 200, %{data: Enum.map(cats, &JSON.category/1)})
  end

  post "/categories" do
    case Planning.create_category(conn.assigns.current_user.id, conn.body_params) do
      {:ok, cat} -> JSON.send_json(conn, 201, %{data: JSON.category(cat)})
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  patch "/categories/:id" do
    case Planning.update_category(conn.assigns.current_user.id, id, conn.body_params) do
      {:ok, cat} -> JSON.send_json(conn, 200, %{data: JSON.category(cat)})
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  delete "/categories/:id" do
    case Planning.delete_category(conn.assigns.current_user.id, id) do
      {:ok, _} -> send_resp(conn, 204, "")
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  get "/budgets" do
    user_id = conn.assigns.current_user.id

    overview =
      case conn.query_params["month"] do
        m when is_binary(m) and byte_size(m) == 7 -> Planning.budgets_overview(user_id, m)
        _ -> Planning.budgets_overview(user_id)
      end

    JSON.send_json(conn, 200, %{data: overview})
  end

  # ---- ACCOUNTS (FV-004) ----
  get "/accounts" do
    user_id = conn.assigns.current_user.id
    include_archived = conn.query_params["include_archived"] == "true"
    accounts = Finance.list_accounts(user_id, include_archived: include_archived)
    summary = Finance.accounts_summary(user_id)

    JSON.send_json(conn, 200, %{
      data: Enum.map(accounts, &JSON.account/1),
      meta: %{summary: summary}
    })
  end

  post "/accounts" do
    case Finance.create_account(conn.assigns.current_user.id, conn.body_params) do
      {:ok, account} -> JSON.send_json(conn, 201, %{data: JSON.account(account)})
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  patch "/accounts/:id" do
    case Finance.update_account(conn.assigns.current_user.id, id, conn.body_params) do
      {:ok, account} -> JSON.send_json(conn, 200, %{data: JSON.account(account)})
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  delete "/accounts/:id" do
    case Finance.archive_account(conn.assigns.current_user.id, id) do
      {:ok, account} -> JSON.send_json(conn, 200, %{data: JSON.account(account)})
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  # ---- CREDIT CARDS (FV-005) ----
  get "/credit_cards" do
    user_id = conn.assigns.current_user.id

    opts =
      if month = conn.query_params["month"],
        do: [reference_month: month],
        else: []

    cards = Finance.list_credit_cards(user_id, opts)
    JSON.send_json(conn, 200, %{data: Enum.map(cards, &JSON.credit_card_summary/1)})
  end

  get "/credit_cards/:id" do
    user_id = conn.assigns.current_user.id

    res =
      case conn.query_params["month"] do
        nil -> Finance.get_credit_card_with_summary(user_id, id)
        m -> Finance.get_credit_card_with_summary(user_id, id, m)
      end

    case res do
      {:ok, card_summary} ->
        JSON.send_json(conn, 200, %{data: JSON.credit_card_summary(card_summary)})

      {:error, reason} ->
        JSON.send_error(conn, reason)
    end
  end

  post "/credit_cards" do
    case Finance.create_credit_card(conn.assigns.current_user.id, conn.body_params) do
      {:ok, card} -> JSON.send_json(conn, 201, %{data: JSON.credit_card(card)})
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  patch "/credit_cards/:id" do
    case Finance.update_credit_card(conn.assigns.current_user.id, id, conn.body_params) do
      {:ok, card} -> JSON.send_json(conn, 200, %{data: JSON.credit_card(card)})
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  delete "/credit_cards/:id" do
    case Finance.archive_credit_card(conn.assigns.current_user.id, id) do
      {:ok, card} -> JSON.send_json(conn, 200, %{data: JSON.credit_card(card)})
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  # ---- CREDIT CARD BILL PAYMENTS ----
  get "/card_bill_payments" do
    payments = Finance.list_card_bill_payments(conn.assigns.current_user.id, conn.query_params)
    JSON.send_json(conn, 200, %{data: Enum.map(payments, &JSON.card_bill_payment/1)})
  end

  post "/credit_cards/:id/bill_payments" do
    case Finance.pay_credit_card_bill(conn.assigns.current_user.id, id, conn.body_params) do
      {:ok, payment} -> JSON.send_json(conn, 201, %{data: JSON.card_bill_payment(payment)})
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  patch "/card_bill_payments/:id" do
    case Finance.update_card_bill_payment(conn.assigns.current_user.id, id, conn.body_params) do
      {:ok, :deleted} -> send_resp(conn, 204, "")
      {:ok, payment} -> JSON.send_json(conn, 200, %{data: JSON.card_bill_payment(payment)})
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  delete "/card_bill_payments/:id" do
    case Finance.delete_card_bill_payment(conn.assigns.current_user.id, id) do
      {:ok, :deleted} -> send_resp(conn, 204, "")
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  # ---- TRANSACTIONS, INSTALLMENTS & CSV IMPORT (FV-006 / FV-007 / FV-009) ----
  post "/transactions/import" do
    account_id = conn.body_params["account_id"] || ""
    csv = conn.body_params["csv"] || ""

    case CSVImporter.import_csv(conn.assigns.current_user.id, account_id, csv) do
      {:ok, report} -> JSON.send_json(conn, 200, %{data: report})
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  get "/transactions" do
    txs = Finance.list_transactions(conn.assigns.current_user.id, conn.query_params)
    JSON.send_json(conn, 200, %{data: Enum.map(txs, &JSON.transaction/1)})
  end

  get "/transactions/:id" do
    case Finance.get_transaction(conn.assigns.current_user.id, id) do
      nil -> JSON.send_error(conn, :not_found)
      tx -> JSON.send_json(conn, 200, %{data: JSON.transaction(tx)})
    end
  end

  post "/transactions" do
    case Finance.create_transaction(conn.assigns.current_user.id, conn.body_params) do
      {:ok, %{installment_group: group, transactions: txs}} ->
        JSON.send_json(conn, 201, %{
          data: %{
            installment_group: JSON.installment_group(group),
            transactions: Enum.map(txs, &JSON.transaction/1)
          }
        })

      {:ok, tx} ->
        JSON.send_json(conn, 201, %{data: JSON.transaction(tx)})

      {:error, reason} ->
        JSON.send_error(conn, reason)
    end
  end

  patch "/transactions/:id" do
    case Finance.update_transaction(conn.assigns.current_user.id, id, conn.body_params) do
      {:ok, tx} -> JSON.send_json(conn, 200, %{data: JSON.transaction(tx)})
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  delete "/transactions/:id" do
    delete_group = conn.query_params["delete_group"] == "true"

    case Finance.delete_transaction(conn.assigns.current_user.id, id, delete_group: delete_group) do
      {:ok, :deleted} -> send_resp(conn, 204, "")
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  # ---- RECURRING RULES (FV-011) ----
  get "/recurring_rules" do
    rules = Planning.list_recurring_rules(conn.assigns.current_user.id)
    JSON.send_json(conn, 200, %{data: Enum.map(rules, &JSON.recurring_rule/1)})
  end

  post "/recurring_rules/materialize" do
    case Planning.materialize_recurring_rules(conn.assigns.current_user.id, conn.body_params) do
      {:ok, result} ->
        JSON.send_json(conn, 200, %{
          data: %{
            month: result.month,
            created: result.created,
            skipped: result.skipped,
            transactions: Enum.map(result.transactions, &JSON.transaction/1)
          }
        })

      {:error, reason} ->
        JSON.send_error(conn, reason)
    end
  end

  post "/recurring_rules/:id/materialize" do
    params = Map.put(conn.body_params, "rule_id", id)

    case Planning.materialize_recurring_rules(conn.assigns.current_user.id, params) do
      {:ok, result} ->
        JSON.send_json(conn, 200, %{
          data: %{
            month: result.month,
            created: result.created,
            skipped: result.skipped,
            transactions: Enum.map(result.transactions, &JSON.transaction/1)
          }
        })

      {:error, reason} ->
        JSON.send_error(conn, reason)
    end
  end

  post "/recurring_rules" do
    case Planning.create_recurring_rule(conn.assigns.current_user.id, conn.body_params) do
      {:ok, rule} -> JSON.send_json(conn, 201, %{data: JSON.recurring_rule(rule)})
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  patch "/recurring_rules/:id" do
    case Planning.update_recurring_rule(conn.assigns.current_user.id, id, conn.body_params) do
      {:ok, rule} -> JSON.send_json(conn, 200, %{data: JSON.recurring_rule(rule)})
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  delete "/recurring_rules/:id" do
    case Planning.delete_recurring_rule(conn.assigns.current_user.id, id) do
      {:ok, _} -> send_resp(conn, 204, "")
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  # ---- RECURRING RULE AMOUNT CHANGES (FV-020) ----
  get "/recurring_rules/:id/amount_changes" do
    case Planning.list_recurring_rule_amount_changes(conn.assigns.current_user.id, id) do
      {:ok, changes} ->
        JSON.send_json(conn, 200, %{data: Enum.map(changes, &JSON.recurring_rule_amount_change/1)})

      {:error, reason} ->
        JSON.send_error(conn, reason)
    end
  end

  post "/recurring_rules/:id/amount_changes" do
    case Planning.create_recurring_rule_amount_change(
           conn.assigns.current_user.id,
           id,
           conn.body_params
         ) do
      {:ok, change} ->
        JSON.send_json(conn, 201, %{data: JSON.recurring_rule_amount_change(change)})

      {:error, reason} ->
        JSON.send_error(conn, reason)
    end
  end

  patch "/recurring_rules/:id/amount_changes/:change_id" do
    case Planning.update_recurring_rule_amount_change(
           conn.assigns.current_user.id,
           id,
           change_id,
           conn.body_params
         ) do
      {:ok, change} ->
        JSON.send_json(conn, 200, %{data: JSON.recurring_rule_amount_change(change)})

      {:error, reason} ->
        JSON.send_error(conn, reason)
    end
  end

  delete "/recurring_rules/:id/amount_changes/:change_id" do
    case Planning.delete_recurring_rule_amount_change(
           conn.assigns.current_user.id,
           id,
           change_id
         ) do
      {:ok, _} -> send_resp(conn, 204, "")
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  # ---- FINANCIAL GOALS (FV-012) ----
  get "/goals" do
    goals = Planning.list_goals(conn.assigns.current_user.id)
    JSON.send_json(conn, 200, %{data: Enum.map(goals, &JSON.goal_enriched/1)})
  end

  post "/goals" do
    case Planning.create_goal(conn.assigns.current_user.id, conn.body_params) do
      {:ok, enriched} -> JSON.send_json(conn, 201, %{data: JSON.goal_enriched(enriched)})
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  patch "/goals/:id" do
    case Planning.update_goal(conn.assigns.current_user.id, id, conn.body_params) do
      {:ok, enriched} -> JSON.send_json(conn, 200, %{data: JSON.goal_enriched(enriched)})
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  delete "/goals/:id" do
    case Planning.delete_goal(conn.assigns.current_user.id, id) do
      {:ok, _} -> send_resp(conn, 204, "")
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  # ---- PROJECTIONS & SCENARIOS (FV-013 / FV-014 / FV-015) ----
  get "/projections/short_term" do
    days = parse_pos_int(conn.query_params["days"], 30)
    scenario_id = conn.query_params["scenario_id"]

    result =
      Projections.short_term_projection(conn.assigns.current_user.id,
        days: days,
        scenario: scenario_id
      )

    JSON.send_json(conn, 200, %{data: result})
  end

  get "/projections/long_term" do
    months = parse_pos_int(conn.query_params["months"], 36)
    scenario_id = conn.query_params["scenario_id"]

    result =
      Projections.long_term_projection(conn.assigns.current_user.id,
        months: months,
        scenario: scenario_id
      )

    JSON.send_json(conn, 200, %{data: result})
  end

  post "/projections/preview-purchase" do
    case Projections.preview_purchase(conn.assigns.current_user.id, conn.body_params) do
      {:ok, result} -> JSON.send_json(conn, 200, %{data: result})
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  get "/scenarios" do
    scenarios = Projections.list_scenarios(conn.assigns.current_user.id)
    JSON.send_json(conn, 200, %{data: Enum.map(scenarios, &JSON.scenario/1)})
  end

  post "/scenarios" do
    case Projections.create_scenario(conn.assigns.current_user.id, conn.body_params) do
      {:ok, scenario} -> JSON.send_json(conn, 201, %{data: JSON.scenario(scenario)})
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  patch "/scenarios/:id" do
    case Projections.update_scenario(conn.assigns.current_user.id, id, conn.body_params) do
      {:ok, scenario} -> JSON.send_json(conn, 200, %{data: JSON.scenario(scenario)})
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  delete "/scenarios/:id" do
    case Projections.delete_scenario(conn.assigns.current_user.id, id) do
      {:ok, _} -> send_resp(conn, 204, "")
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  # ---- BALANCE SNAPSHOTS (FV-016) ----
  get "/snapshots" do
    snaps = Projections.list_snapshots(conn.assigns.current_user.id)
    JSON.send_json(conn, 200, %{data: Enum.map(snaps, &JSON.snapshot/1)})
  end

  post "/snapshots/capture" do
    case Projections.capture_snapshot_for_user(conn.assigns.current_user.id) do
      {:ok, snap} -> JSON.send_json(conn, 201, %{data: JSON.snapshot(snap)})
      {:error, reason} -> JSON.send_error(conn, reason)
    end
  end

  match _ do
    JSON.send_error(conn, :not_found)
  end

  defp parse_pos_int(nil, default), do: default

  defp parse_pos_int(str, default) do
    case Integer.parse(str) do
      {n, ""} when n > 0 -> n
      _ -> default
    end
  end
end
