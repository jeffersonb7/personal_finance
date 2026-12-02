defmodule FinVistaWeb.PlanningAndProjectionsTest do
  use FinVista.DataCase, async: false
  import Plug.Test
  import Plug.Conn

  alias FinVistaWeb.Router

  @opts Router.init([])

  defp json_req(method, path, body, token) do
    conn =
      case body do
        nil -> conn(method, path)
        map -> conn(method, path, Jason.encode!(map)) |> put_req_header("content-type", "application/json")
      end

    conn =
      if token,
        do: put_req_header(conn, "authorization", "Bearer #{token}"),
        else: conn

    Router.call(conn, @opts)
  end

  defp setup_user(email) do
    res =
      json_req(:post, "/api/v1/auth/register", %{
        email: email,
        name: "Tester",
        password: "password123"
      }, nil)

    assert res.status == 201
    %{"data" => %{"token" => token, "user" => user}} = Jason.decode!(res.resp_body)
    %{"data" => cats} = Jason.decode!(json_req(:get, "/api/v1/categories", nil, token).resp_body)
    {token, user, cats}
  end

  describe "Issue #6 (FV-009) Idempotent CSV Import" do
    test "imports CSV rows, skips duplicates on re-import, reports errors, and updates balance once" do
      {token, _, _} = setup_user("csv@finvista.app")

      %{"data" => %{"id" => acc_id}} =
        Jason.decode!(
          json_req(:post, "/api/v1/accounts", %{
            name: "Conta CSV",
            institution: "Itaú",
            type: "checking",
            balance_cents: 100_000
          }, token).resp_body
        )

      csv = """
      data;descricao;valor
      10/05/2026;Salário;5000,00
      12/05/2026;Mercado;-250,50
      linha_invalida
      """

      res1 = json_req(:post, "/api/v1/transactions/import", %{account_id: acc_id, csv: csv}, token)
      assert res1.status == 200
      %{"data" => report1} = Jason.decode!(res1.resp_body)
      assert report1["imported"] == 2
      assert report1["duplicates_skipped"] == 0
      assert length(report1["errors"]) == 1

      # Re-import exact same CSV -> 0 imported, 2 duplicates skipped
      res2 = json_req(:post, "/api/v1/transactions/import", %{account_id: acc_id, csv: csv}, token)
      assert res2.status == 200
      %{"data" => report2} = Jason.decode!(res2.resp_body)
      assert report2["imported"] == 0
      assert report2["duplicates_skipped"] == 2

      # Balance updated exactly once: 100_000 + 500_000 - 25_050 = 574_950
      acc = hd(Jason.decode!(json_req(:get, "/api/v1/accounts", nil, token).resp_body)["data"])
      assert acc["balance_cents"] == 574_950
    end
  end

  describe "Issues #7, #8, #9 (FV-010 / FV-011 / FV-012) Budgets, Recurring Rules & Goals" do
    test "computes 50/30/20 budgets, manages recurring rules, and calculates goal months remaining" do
      {token, _, cats} = setup_user("planning@finvista.app")
      sal_cat = Enum.find(cats, &(&1["type"] == "income"))
      housing_cat = Enum.find(cats, &(&1["name"] == "Moradia"))

      %{"data" => %{"id" => acc_id}} =
        Jason.decode!(
          json_req(:post, "/api/v1/accounts", %{
            name: "Conta",
            institution: "Nubank",
            type: "checking",
            balance_cents: 500_000
          }, token).resp_body
        )

      # Update category budget
      assert json_req(:patch, "/api/v1/categories/#{housing_cat["id"]}", %{monthly_budget_cents: 200_000}, token).status == 200

      # Insert income (10_000) and housing expense (2_200 -> over budget 2_000)
      assert json_req(:post, "/api/v1/transactions", %{
               description: "Salário",
               amount_cents: 1_000_000,
               type: "income",
               occurred_on: "2026-05-05",
               category_id: sal_cat["id"],
               account_id: acc_id
             }, token).status == 201

      assert json_req(:post, "/api/v1/transactions", %{
               description: "Aluguel",
               amount_cents: 220_000,
               type: "expense",
               occurred_on: "2026-05-10",
               category_id: housing_cat["id"],
               account_id: acc_id
             }, token).status == 201

      budgets_res = json_req(:get, "/api/v1/budgets?month=2026-05", nil, token)
      assert budgets_res.status == 200
      %{"data" => budgets} = Jason.decode!(budgets_res.resp_body)
      assert budgets["month_income_cents"] == 1_000_000
      housing_item = Enum.find(budgets["categories"], &(&1["category_id"] == housing_cat["id"]))
      assert housing_item["status"] == "over"
      assert budgets["rule_50_30_20"]["essential_percent"] == 22.0

      # FV-011 Recurring Rules CRUD
      rec_res =
        json_req(:post, "/api/v1/recurring_rules", %{
          description: "Salário Mensal",
          amount_cents: 1_000_000,
          type: "income",
          frequency: "monthly",
          day_of_month: 5,
          start_date: "2025-01-01",
          category_id: sal_cat["id"],
          account_id: acc_id
        }, token)

      assert rec_res.status == 201
      rec_id = Jason.decode!(rec_res.resp_body)["data"]["id"]
      assert json_req(:patch, "/api/v1/recurring_rules/#{rec_id}", %{active: false}, token).status == 200
      assert json_req(:delete, "/api/v1/recurring_rules/#{rec_id}", nil, token).status == 204

      # FV-012 Goals CRUD + months remaining
      goal_res =
        json_req(:post, "/api/v1/goals", %{
          name: "Reserva 6 meses",
          target_amount_cents: 3_000_000,
          current_amount_cents: 1_000_000,
          monthly_contribution_cents: 200_000,
          deadline: "2027-12-31",
          priority: "high"
        }, token)

      assert goal_res.status == 201
      %{"data" => goal} = Jason.decode!(goal_res.resp_body)
      assert goal["remaining_cents"] == 2_000_000
      assert goal["estimated_months_remaining"] == 10
    end
  end

  describe "Issues #10, #11, #12, #13 (FV-013..FV-016) Projections, What-If Scenarios & Snapshots" do
    test "generates short-term and long-term projections with persisted scenario and captures idempotent snapshots" do
      {token, _, cats} = setup_user("proj@finvista.app")
      sal_cat = Enum.find(cats, &(&1["type"] == "income"))
      exp_cat = Enum.find(cats, &(&1["type"] == "expense"))

      %{"data" => %{"id" => acc_id}} =
        Jason.decode!(
          json_req(:post, "/api/v1/accounts", %{
            name: "Conta",
            institution: "Itaú",
            type: "checking",
            balance_cents: 800_000,
            include_in_liquidity: true
          }, token).resp_body
        )

      assert json_req(:post, "/api/v1/accounts", %{
               name: "Carteira XP",
               institution: "XP",
               type: "investment",
               balance_cents: 5_000_000,
               include_in_liquidity: false
             }, token).status == 201

      assert json_req(:post, "/api/v1/recurring_rules", %{
               description: "Salário",
               amount_cents: 1_000_000,
               type: "income",
               frequency: "monthly",
               day_of_month: 5,
               start_date: "2025-01-01",
               category_id: sal_cat["id"],
               account_id: acc_id
             }, token).status == 201

      assert json_req(:post, "/api/v1/recurring_rules", %{
               description: "Aluguel",
               amount_cents: 300_000,
               type: "expense",
               frequency: "monthly",
               day_of_month: 10,
               start_date: "2025-01-01",
               category_id: exp_cat["id"],
               account_id: acc_id
             }, token).status == 201

      # Persist What-If Scenario (FV-015): 3 months without income + -500k one-time event
      scen_res =
        json_req(:post, "/api/v1/scenarios", %{
          name: "Estresse 3m",
          income_pause_months: 3,
          one_time_event_amount_cents: -500_000,
          one_time_event_month_offset: 1,
          extra_monthly_investment_cents: 100_000,
          annual_investment_return_bps: 1200
        }, token)

      assert scen_res.status == 201
      scen_id = Jason.decode!(scen_res.resp_body)["data"]["id"]

      # Short-term 60 days projection (FV-013)
      st_res = json_req(:get, "/api/v1/projections/short_term?days=60&scenario_id=#{scen_id}", nil, token)
      assert st_res.status == 200
      %{"data" => st} = Jason.decode!(st_res.resp_body)
      assert length(st["points"]) == 60
      last_st = List.last(st["points"])
      assert last_st["scenario_balance_cents"] < last_st["baseline_balance_cents"]

      # Long-term 24 months projection (FV-014)
      lt_res = json_req(:get, "/api/v1/projections/long_term?months=24&scenario_id=#{scen_id}", nil, token)
      assert lt_res.status == 200
      %{"data" => lt} = Jason.decode!(lt_res.resp_body)
      assert length(lt["points"]) == 24

      # Capture daily balance snapshot twice (idempotent upsert, FV-016)
      assert json_req(:post, "/api/v1/snapshots/capture", %{}, token).status == 201
      assert json_req(:post, "/api/v1/snapshots/capture", %{}, token).status == 201

      snaps = Jason.decode!(json_req(:get, "/api/v1/snapshots", nil, token).resp_body)["data"]
      assert length(snaps) == 1
      assert hd(snaps)["net_worth_cents"] == 5_800_000
    end
  end

  describe "Issue #25 (FV-028) Recurring Rule Editing & Materialize Overrides" do
    test "edits recurring rule switching between account and credit card, and materializes with custom overrides" do
      {token, _, cats} = setup_user("fv028@finvista.app")
      {other_token, _, _} = setup_user("fv028_other@finvista.app")

      housing_cat = Enum.find(cats, &(&1["name"] == "Moradia"))
      other_cat = Enum.find(cats, &(&1["type"] == "expense" and &1["id"] != housing_cat["id"]))

      %{"data" => %{"id" => acc1_id}} =
        Jason.decode!(
          json_req(:post, "/api/v1/accounts", %{
            name: "Conta Principal",
            institution: "Inter",
            type: "checking",
            balance_cents: 500_000
          }, token).resp_body
        )

      %{"data" => %{"id" => acc2_id}} =
        Jason.decode!(
          json_req(:post, "/api/v1/accounts", %{
            name: "Conta Reserva",
            institution: "Nubank",
            type: "checking",
            balance_cents: 300_000
          }, token).resp_body
        )

      %{"data" => %{"id" => other_acc_id}} =
        Jason.decode!(
          json_req(:post, "/api/v1/accounts", %{
            name: "Conta Alheia",
            institution: "Itaú",
            type: "checking",
            balance_cents: 100_000
          }, other_token).resp_body
        )

      %{"data" => %{"id" => card_id}} =
        Jason.decode!(
          json_req(:post, "/api/v1/credit_cards", %{
            name: "Nubank Roxinho",
            institution: "Nubank",
            brand: "Mastercard",
            limit_cents: 400_000,
            closing_day: 25,
            due_day: 5
          }, token).resp_body
        )

      # Create recurring rule linked to acc1
      create_res =
        json_req(:post, "/api/v1/recurring_rules", %{
          description: "Internet Fibra",
          amount_cents: 12_000,
          type: "expense",
          frequency: "monthly",
          day_of_month: 10,
          start_date: "2026-01-01",
          category_id: housing_cat["id"],
          account_id: acc1_id
        }, token)

      assert create_res.status == 201
      rule_id = Jason.decode!(create_res.resp_body)["data"]["id"]

      # Edit recurring rule: change description, amount, day_of_month and switch to credit card
      patch_card_res =
        json_req(:patch, "/api/v1/recurring_rules/#{rule_id}", %{
          description: "Internet Fibra 1Gbps",
          amount_cents: 15_000,
          day_of_month: 15,
          credit_card_id: card_id
        }, token)

      assert patch_card_res.status == 200
      patched_card = Jason.decode!(patch_card_res.resp_body)["data"]
      assert patched_card["description"] == "Internet Fibra 1Gbps"
      assert patched_card["amount_cents"] == 15_000
      assert patched_card["day_of_month"] == 15
      assert patched_card["credit_card_id"] == card_id
      assert is_nil(patched_card["account_id"])

      # Edit again switching back to acc1 (clears credit_card_id)
      patch_acc_res =
        json_req(:patch, "/api/v1/recurring_rules/#{rule_id}", %{
          account_id: acc1_id
        }, token)

      assert patch_acc_res.status == 200
      patched_acc = Jason.decode!(patch_acc_res.resp_body)["data"]
      assert patched_acc["account_id"] == acc1_id
      assert is_nil(patched_acc["credit_card_id"])

      # Reject materialize with another user's account_id (404)
      bad_mat =
        json_req(:post, "/api/v1/recurring_rules/#{rule_id}/materialize", %{
          month: "2026-06",
          account_id: other_acc_id,
          amount_cents: 16_500,
          status: "cleared"
        }, token)

      assert bad_mat.status == 404

      # Materialize with overrides: acc2, custom amount/date/description/category, cleared
      mat_res =
        json_req(:post, "/api/v1/recurring_rules/#{rule_id}/materialize", %{
          month: "2026-06",
          description: "Internet Fibra (Junho com taxa)",
          amount_cents: 16_500,
          occurred_on: "2026-06-18",
          category_id: other_cat["id"],
          account_id: acc2_id,
          status: "cleared"
        }, token)

      assert mat_res.status == 200
      %{"data" => mat_data} = Jason.decode!(mat_res.resp_body)
      assert mat_data["created"] == 1
      assert mat_data["skipped"] == 0
      [tx] = mat_data["transactions"]
      assert tx["description"] == "Internet Fibra (Junho com taxa)"
      assert tx["amount_cents"] == 16_500
      assert tx["occurred_on"] == "2026-06-18"
      assert tx["category_id"] == other_cat["id"]
      assert tx["account_id"] == acc2_id
      assert is_nil(tx["credit_card_id"])
      assert tx["status"] == "cleared"
      assert tx["recurring_rule_id"] == rule_id

      # Verify acc2 balance updated atomically (300_000 - 16_500 = 283_500) and acc1 untouched
      accounts = Jason.decode!(json_req(:get, "/api/v1/accounts", nil, token).resp_body)["data"]
      assert Enum.find(accounts, &(&1["id"] == acc2_id))["balance_cents"] == 283_500
      assert Enum.find(accounts, &(&1["id"] == acc1_id))["balance_cents"] == 500_000

      # Idempotency: materializing same month again skips
      dup_res =
        json_req(:post, "/api/v1/recurring_rules/#{rule_id}/materialize", %{
          month: "2026-06",
          amount_cents: 16_500
        }, token)

      assert dup_res.status == 200
      assert Jason.decode!(dup_res.resp_body)["data"]["created"] == 0
      assert Jason.decode!(dup_res.resp_body)["data"]["skipped"] == 1

      # Materialize next month overriding to credit card with custom billing_month and pending status
      mat_card_res =
        json_req(:post, "/api/v1/recurring_rules/#{rule_id}/materialize", %{
          month: "2026-07",
          credit_card_id: card_id,
          billing_month: "2026-08",
          amount_cents: 15_200,
          status: "pending"
        }, token)

      assert mat_card_res.status == 200
      [card_tx] = Jason.decode!(mat_card_res.resp_body)["data"]["transactions"]
      assert card_tx["credit_card_id"] == card_id
      assert is_nil(card_tx["account_id"])
      assert card_tx["billing_month"] == "2026-08"
      assert card_tx["amount_cents"] == 15_200
      assert card_tx["status"] == "pending"
    end
  end
end
