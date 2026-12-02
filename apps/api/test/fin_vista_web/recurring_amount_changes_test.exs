defmodule FinVistaWeb.RecurringAmountChangesTest do
  use FinVista.DataCase, async: false
  import Plug.Test
  import Plug.Conn

  alias FinVista.Finance.{RecurringRule, RecurringRuleAmountChange}
  alias FinVista.Projections
  alias FinVistaWeb.Router

  @opts Router.init([])

  defp json_req(method, path, body, token) do
    conn =
      case body do
        nil ->
          conn(method, path)

        map ->
          conn(method, path, Jason.encode!(map))
          |> put_req_header("content-type", "application/json")
      end

    conn =
      if token,
        do: put_req_header(conn, "authorization", "Bearer #{token}"),
        else: conn

    Router.call(conn, @opts)
  end

  defp setup_user(email) do
    res =
      json_req(
        :post,
        "/api/v1/auth/register",
        %{email: email, name: "Tester", password: "password123"},
        nil
      )

    assert res.status == 201
    %{"data" => %{"token" => token, "user" => user}} = Jason.decode!(res.resp_body)
    %{"data" => cats} = Jason.decode!(json_req(:get, "/api/v1/categories", nil, token).resp_body)
    {token, user, cats}
  end

  describe "RecurringRule.effective_amount_cents/2 unit resolution" do
    test "resolves base amount before changes and most recent effective change on/after effective_from" do
      rule = %RecurringRule{
        amount_cents: 200_000,
        start_date: ~D[2026-01-01],
        day_of_month: 10,
        amount_changes: [
          %RecurringRuleAmountChange{amount_cents: 220_000, effective_from: ~D[2026-06-01]},
          %RecurringRuleAmountChange{amount_cents: 250_000, effective_from: ~D[2026-10-01]}
        ]
      }

      # Before any change
      assert RecurringRule.effective_amount_cents(rule, ~D[2026-05-10]) == 200_000
      # Exact effective_from date
      assert RecurringRule.effective_amount_cents(rule, ~D[2026-06-01]) == 220_000
      # Between first and second change
      assert RecurringRule.effective_amount_cents(rule, ~D[2026-08-10]) == 220_000
      # On/after second change
      assert RecurringRule.effective_amount_cents(rule, ~D[2026-10-10]) == 250_000
      assert RecurringRule.effective_amount_cents(rule, ~D[2027-01-10]) == 250_000
    end
  end

  describe "Issue #17 (FV-020) Scheduled Amount Changes API, Materialization & Projections" do
    test "CRUD, validations (422), multi-tenant isolation, materialization, and projections" do
      {token_a, user_a, cats_a} = setup_user("fv020_a@finvista.app")
      {token_b, _, _} = setup_user("fv020_b@finvista.app")

      housing_cat = Enum.find(cats_a, &(&1["name"] == "Moradia"))
      sal_cat = Enum.find(cats_a, &(&1["type"] == "income"))

      %{"data" => %{"id" => acc_id}} =
        Jason.decode!(
          json_req(
            :post,
            "/api/v1/accounts",
            %{
              name: "Conta Principal",
              institution: "Itaú",
              type: "checking",
              balance_cents: 1_000_000,
              include_in_liquidity: true
            },
            token_a
          ).resp_body
        )

      # Create recurring expense rule: R$ 2.000,00 starting 2026-03-01, ending 2026-12-31
      rule_res =
        json_req(
          :post,
          "/api/v1/recurring_rules",
          %{
            description: "Aluguel",
            amount_cents: 200_000,
            type: "expense",
            frequency: "monthly",
            day_of_month: 10,
            start_date: "2026-03-01",
            end_date: "2026-12-31",
            category_id: housing_cat["id"],
            account_id: acc_id
          },
          token_a
        )

      assert rule_res.status == 201
      rule_id = Jason.decode!(rule_res.resp_body)["data"]["id"]

      # Also add an income rule for long-term projection check
      assert json_req(
               :post,
               "/api/v1/recurring_rules",
               %{
                 description: "Salário",
                 amount_cents: 1_000_000,
                 type: "income",
                 frequency: "monthly",
                 day_of_month: 5,
                 start_date: "2026-01-01",
                 category_id: sal_cat["id"],
                 account_id: acc_id
               },
               token_a
             ).status == 201

      # 1. Validations (422)
      # 1a. amount_cents <= 0
      bad_amt =
        json_req(
          :post,
          "/api/v1/recurring_rules/#{rule_id}/amount_changes",
          %{amount_cents: 0, effective_from: "2026-06-01"},
          token_a
        )

      assert bad_amt.status == 422
      assert Jason.decode!(bad_amt.resp_body)["errors"]["fields"]["amount_cents"]

      # 1b. effective_from < start_date
      before_start =
        json_req(
          :post,
          "/api/v1/recurring_rules/#{rule_id}/amount_changes",
          %{amount_cents: 210_000, effective_from: "2026-02-01"},
          token_a
        )

      assert before_start.status == 422
      assert Jason.decode!(before_start.resp_body)["errors"]["detail"] =~ "anterior"

      # 1c. effective_from > end_date
      after_end =
        json_req(
          :post,
          "/api/v1/recurring_rules/#{rule_id}/amount_changes",
          %{amount_cents: 210_000, effective_from: "2027-01-01"},
          token_a
        )

      assert after_end.status == 422
      assert Jason.decode!(after_end.resp_body)["errors"]["detail"] =~ "posterior"

      # 2. Create two scheduled amount changes
      c1_res =
        json_req(
          :post,
          "/api/v1/recurring_rules/#{rule_id}/amount_changes",
          %{amount_cents: 225_000, effective_from: "2026-06-01", note: "Reajuste IGPM"},
          token_a
        )

      assert c1_res.status == 201
      c1_id = Jason.decode!(c1_res.resp_body)["data"]["id"]

      # 1d. Duplicate (recurring_rule_id, effective_from) -> 422
      dup_res =
        json_req(
          :post,
          "/api/v1/recurring_rules/#{rule_id}/amount_changes",
          %{amount_cents: 230_000, effective_from: "2026-06-01"},
          token_a
        )

      assert dup_res.status == 422
      assert Jason.decode!(dup_res.resp_body)["errors"]["detail"] =~ "já existe"

      c2_res =
        json_req(
          :post,
          "/api/v1/recurring_rules/#{rule_id}/amount_changes",
          %{amount_cents: 250_000, effective_from: "2026-09", note: "Renovação"},
          token_a
        )

      assert c2_res.status == 201
      c2_data = Jason.decode!(c2_res.resp_body)["data"]
      assert c2_data["effective_from"] == "2026-09-01"
      c2_id = c2_data["id"]

      # 3. Multi-tenant isolation: user B cannot read/create/update/delete user A's changes
      assert json_req(:get, "/api/v1/recurring_rules/#{rule_id}/amount_changes", nil, token_b).status ==
               404

      assert json_req(
               :post,
               "/api/v1/recurring_rules/#{rule_id}/amount_changes",
               %{amount_cents: 300_000, effective_from: "2026-07-01"},
               token_b
             ).status == 404

      assert json_req(
               :patch,
               "/api/v1/recurring_rules/#{rule_id}/amount_changes/#{c1_id}",
               %{amount_cents: 300_000},
               token_b
             ).status == 404

      assert json_req(
               :delete,
               "/api/v1/recurring_rules/#{rule_id}/amount_changes/#{c1_id}",
               nil,
               token_b
             ).status == 404

      # 4. List recurring rules includes ordered amount_changes
      rules_list =
        Jason.decode!(json_req(:get, "/api/v1/recurring_rules", nil, token_a).resp_body)["data"]

      rent_rule = Enum.find(rules_list, &(&1["id"] == rule_id))
      assert length(rent_rule["amount_changes"]) == 2
      assert Enum.map(rent_rule["amount_changes"], & &1["amount_cents"]) == [225_000, 250_000]

      # 5. Update first change
      upd_res =
        json_req(
          :patch,
          "/api/v1/recurring_rules/#{rule_id}/amount_changes/#{c1_id}",
          %{amount_cents: 230_000, note: "Reajuste atualizado"},
          token_a
        )

      assert upd_res.status == 200
      assert Jason.decode!(upd_res.resp_body)["data"]["amount_cents"] == 230_000

      # 6. Materialization uses effective amount for each month
      mat_may =
        json_req(
          :post,
          "/api/v1/recurring_rules/#{rule_id}/materialize",
          %{month: "2026-05", status: "cleared"},
          token_a
        )

      assert mat_may.status == 200
      [tx_may] = Jason.decode!(mat_may.resp_body)["data"]["transactions"]
      assert tx_may["amount_cents"] == 200_000

      mat_jun =
        json_req(
          :post,
          "/api/v1/recurring_rules/#{rule_id}/materialize",
          %{month: "2026-06", status: "cleared"},
          token_a
        )

      assert mat_jun.status == 200
      [tx_jun] = Jason.decode!(mat_jun.resp_body)["data"]["transactions"]
      assert tx_jun["amount_cents"] == 230_000

      mat_sep =
        json_req(
          :post,
          "/api/v1/recurring_rules/#{rule_id}/materialize",
          %{month: "2026-09", status: "cleared"},
          token_a
        )

      assert mat_sep.status == 200
      [tx_sep] = Jason.decode!(mat_sep.resp_body)["data"]["transactions"]
      assert tx_sep["amount_cents"] == 250_000

      # 7. Short-term projection uses 200_000 on 2026-05-10 and 230_000 on 2026-06-10
      st =
        Projections.short_term_projection(user_a["id"],
          days: 45,
          reference_date: ~D[2026-05-01]
        )

      may_10 = Enum.find(st.points, &(&1.date == "2026-05-10"))
      jun_10 = Enum.find(st.points, &(&1.date == "2026-06-10"))

      assert Enum.any?(
               may_10.events,
               &(&1.description == "Aluguel" and &1.amount_cents == -200_000)
             )

      assert Enum.any?(
               jun_10.events,
               &(&1.description == "Aluguel" and &1.amount_cents == -230_000)
             )

      # 8. Long-term projection reflects step-ups across months (zero inflation scenario for exact check)
      zero_infl_scenario = %{Projections.default_scenario() | annual_inflation_bps: 0}

      lt =
        Projections.long_term_projection(user_a["id"],
          months: 6,
          reference_date: ~D[2026-04-15],
          scenario: zero_infl_scenario
        )

      p_may = Enum.find(lt.points, &(&1.month == "2026-05"))
      p_jun = Enum.find(lt.points, &(&1.month == "2026-06"))
      p_sep = Enum.find(lt.points, &(&1.month == "2026-09"))

      assert p_jun.projected_expenses_cents - p_may.projected_expenses_cents == 30_000
      assert p_sep.projected_expenses_cents - p_jun.projected_expenses_cents == 20_000

      # 9. Delete second change
      assert json_req(
               :delete,
               "/api/v1/recurring_rules/#{rule_id}/amount_changes/#{c2_id}",
               nil,
               token_a
             ).status == 204

      remaining =
        Jason.decode!(
          json_req(:get, "/api/v1/recurring_rules/#{rule_id}/amount_changes", nil, token_a).resp_body
        )["data"]

      assert length(remaining) == 1
    end
  end
end
