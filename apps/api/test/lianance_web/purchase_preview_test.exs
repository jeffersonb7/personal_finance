defmodule LiananceWeb.PurchasePreviewTest do
  use Lianance.DataCase, async: false
  import Plug.Test
  import Plug.Conn

  alias Lianance.Repo
  alias Lianance.Finance.{Account, InstallmentGroup, Transaction}
  alias LiananceWeb.Router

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
        %{email: email, name: "Preview Tester", password: "password123"},
        nil
      )

    assert res.status == 201
    %{"data" => %{"token" => token, "user" => user}} = Jason.decode!(res.resp_body)
    %{"data" => cats} = Jason.decode!(json_req(:get, "/api/v1/categories", nil, token).resp_body)
    {token, user, cats}
  end

  describe "Issue #18 (FV-021) POST /api/v1/projections/preview-purchase" do
    test "simulates cash account purchase without persisting anything and highlights negative/safety alerts" do
      {token, _user, cats} = setup_user("preview-cash@lianance.app")
      sal_cat = Enum.find(cats, &(&1["type"] == "income"))
      exp_cat = Enum.find(cats, &(&1["type"] == "expense"))

      %{"data" => %{"id" => acc_id}} =
        Jason.decode!(
          json_req(
            :post,
            "/api/v1/accounts",
            %{
              name: "Conta Principal",
              institution: "Itaú",
              type: "checking",
              balance_cents: 600_000,
              include_in_liquidity: true
            },
            token
          ).resp_body
        )

      assert json_req(
               :post,
               "/api/v1/recurring_rules",
               %{
                 description: "Salário",
                 amount_cents: 500_000,
                 type: "income",
                 frequency: "monthly",
                 day_of_month: 5,
                 start_date: "2025-01-01",
                 category_id: sal_cat["id"],
                 account_id: acc_id
               },
               token
             ).status == 201

      assert json_req(
               :post,
               "/api/v1/recurring_rules",
               %{
                 description: "Aluguel",
                 amount_cents: 400_000,
                 type: "expense",
                 frequency: "monthly",
                 day_of_month: 10,
                 start_date: "2025-01-01",
                 category_id: exp_cat["id"],
                 account_id: acc_id
               },
               token
             ).status == 201

      tx_count_before = Repo.aggregate(Transaction, :count, :id)
      group_count_before = Repo.aggregate(InstallmentGroup, :count, :id)

      # Purchase of R$ 7.000,00 exceeds current R$ 6.000,00 balance -> goes negative
      res =
        json_req(
          :post,
          "/api/v1/projections/preview-purchase",
          %{
            description: "Notebook Pro",
            amount_cents: 700_000,
            purchase_date: "2026-05-10",
            reference_date: "2026-05-10",
            payment_method: "account",
            account_id: acc_id,
            installments: 1,
            months: 6
          },
          token
        )

      assert res.status == 200
      %{"data" => data} = Jason.decode!(res.resp_body)

      assert data["horizon_months"] == 6
      assert length(data["points"]) == 6
      assert data["credit_card_impact"] == nil
      assert data["purchase"]["description"] == "Notebook Pro"
      assert data["purchase"]["amount_cents"] == 700_000

      first_pt = hd(data["points"])
      assert first_pt["month"] == "2026-05"
      assert first_pt["baseline_balance_cents"] == 600_000
      assert first_pt["simulated_balance_cents"] == -100_000
      assert first_pt["delta_cents"] == -700_000
      assert first_pt["is_negative"] == true
      assert first_pt["is_below_safety_threshold"] == true

      assert data["summary"]["goes_negative"] == true
      assert data["summary"]["below_safety_threshold"] == true
      assert data["summary"]["first_negative_month"] == "2026-05"
      assert data["summary"]["min_simulated_balance_cents"] == -100_000
      assert data["summary"]["final_delta_cents"] == -700_000
      assert data["summary"]["status"] == "danger"

      # Strictly read-only: zero DB mutations
      assert Repo.aggregate(Transaction, :count, :id) == tx_count_before
      assert Repo.aggregate(InstallmentGroup, :count, :id) == group_count_before
      assert Repo.get!(Account, acc_id).balance_cents == 600_000
    end

    test "simulates credit card installment purchase respecting closing_day, due_day, cent remainder, invoices, and limit without DB writes" do
      {token, _user, cats} = setup_user("preview-card@lianance.app")
      exp_cat = Enum.find(cats, &(&1["type"] == "expense"))

      %{"data" => %{"id" => acc_id}} =
        Jason.decode!(
          json_req(
            :post,
            "/api/v1/accounts",
            %{
              name: "Conta Corrente",
              institution: "Nubank",
              type: "checking",
              balance_cents: 1_500_000,
              include_in_liquidity: true
            },
            token
          ).resp_body
        )

      # Card closes day 24, due day 1 -> purchase on 2026-05-24 goes to 2026-07!
      %{"data" => %{"id" => card_id}} =
        Jason.decode!(
          json_req(
            :post,
            "/api/v1/credit_cards",
            %{
              name: "Nubank Ultravioleta",
              institution: "Nubank",
              brand: "Mastercard",
              limit_cents: 500_000,
              closing_day: 24,
              due_day: 1,
              default_payment_account_id: acc_id
            },
            token
          ).resp_body
        )

      # Existing transaction billed to 2026-07 (R$ 1.000,00)
      assert json_req(
               :post,
               "/api/v1/transactions",
               %{
                 description: "Compra existente",
                 amount_cents: 100_000,
                 type: "expense",
                 occurred_on: "2026-05-25",
                 category_id: exp_cat["id"],
                 credit_card_id: card_id
               },
               token
             ).status == 201

      tx_count_before = Repo.aggregate(Transaction, :count, :id)
      group_count_before = Repo.aggregate(InstallmentGroup, :count, :id)

      # R$ 1.000,00 in 3x = 33334, 33333, 33333 (remainder cent on 1st installment)
      res =
        json_req(
          :post,
          "/api/v1/projections/preview-purchase",
          %{
            description: "Monitor 4K",
            amount_cents: 100_000,
            purchase_date: "2026-05-24",
            reference_date: "2026-05-10",
            payment_method: "credit_card",
            credit_card_id: card_id,
            installments: 3,
            months: 6
          },
          token
        )

      assert res.status == 200
      %{"data" => data} = Jason.decode!(res.resp_body)

      assert data["purchase"]["first_billing_month"] == "2026-07"
      impact = data["credit_card_impact"]
      assert impact["credit_card_id"] == card_id
      assert impact["closing_day"] == 24
      assert impact["due_day"] == 1
      assert impact["limit_cents"] == 500_000
      assert impact["used_limit_before_cents"] == 100_000
      assert impact["used_limit_after_cents"] == 200_000
      assert impact["available_limit_before_cents"] == 400_000
      assert impact["available_limit_after_cents"] == 300_000
      assert impact["exceeds_limit"] == false

      installments = impact["installments"]
      assert length(installments) == 3
      assert Enum.map(installments, & &1["amount_cents"]) == [33_334, 33_333, 33_333]
      assert Enum.map(installments, & &1["billing_month"]) == ["2026-07", "2026-08", "2026-09"]

      # First installment adds to existing R$ 1.000,00 invoice in 2026-07
      first_inst = hd(installments)
      assert first_inst["baseline_invoice_cents"] == 100_000
      assert first_inst["simulated_invoice_cents"] == 133_334

      # Check points map reflects 0 impact in May/Jun and installment impact in Jul/Aug/Sep
      may = Enum.find(data["points"], &(&1["month"] == "2026-05"))
      jun = Enum.find(data["points"], &(&1["month"] == "2026-06"))
      jul = Enum.find(data["points"], &(&1["month"] == "2026-07"))
      aug = Enum.find(data["points"], &(&1["month"] == "2026-08"))
      sep = Enum.find(data["points"], &(&1["month"] == "2026-09"))

      assert may["monthly_purchase_impact_cents"] == 0
      assert jun["monthly_purchase_impact_cents"] == 0
      assert jul["monthly_purchase_impact_cents"] == 33_334
      assert jul["baseline_card_bill_cents"] == 100_000
      assert jul["simulated_card_bill_cents"] == 133_334
      assert aug["monthly_purchase_impact_cents"] == 33_333
      assert sep["monthly_purchase_impact_cents"] == 33_333
      assert data["summary"]["final_delta_cents"] == -100_000

      # Strictly read-only: no transactions or installment_groups created
      assert Repo.aggregate(Transaction, :count, :id) == tx_count_before
      assert Repo.aggregate(InstallmentGroup, :count, :id) == group_count_before
    end

    test "returns 422 for invalid amount, invalid installments, non-existent or cross-tenant account/card" do
      {token1, _, _} = setup_user("preview-val1@lianance.app")
      {token2, _, _} = setup_user("preview-val2@lianance.app")

      %{"data" => %{"id" => acc1_id}} =
        Jason.decode!(
          json_req(
            :post,
            "/api/v1/accounts",
            %{
              name: "Conta User 1",
              institution: "Itaú",
              type: "checking",
              balance_cents: 100_000
            },
            token1
          ).resp_body
        )

      %{"data" => %{"id" => card1_id}} =
        Jason.decode!(
          json_req(
            :post,
            "/api/v1/credit_cards",
            %{
              name: "Cartão User 1",
              institution: "Itaú",
              brand: "Visa",
              limit_cents: 300_000,
              closing_day: 10,
              due_day: 20
            },
            token1
          ).resp_body
        )

      # 1. amount_cents <= 0
      r1 =
        json_req(
          :post,
          "/api/v1/projections/preview-purchase",
          %{amount_cents: 0, payment_method: "account", account_id: acc1_id},
          token1
        )

      assert r1.status == 422
      assert Jason.decode!(r1.resp_body)["errors"]["fields"]["amount_cents"]

      # 2. installments < 1
      r2 =
        json_req(
          :post,
          "/api/v1/projections/preview-purchase",
          %{
            amount_cents: 50_000,
            payment_method: "credit_card",
            credit_card_id: card1_id,
            installments: 0
          },
          token1
        )

      assert r2.status == 422
      assert Jason.decode!(r2.resp_body)["errors"]["fields"]["installments"]

      # 3. non-existent account_id
      r3 =
        json_req(
          :post,
          "/api/v1/projections/preview-purchase",
          %{amount_cents: 50_000, payment_method: "account", account_id: Ecto.UUID.generate()},
          token1
        )

      assert r3.status == 422
      assert Jason.decode!(r3.resp_body)["errors"]["fields"]["account_id"]

      # 4. non-existent credit_card_id
      r4 =
        json_req(
          :post,
          "/api/v1/projections/preview-purchase",
          %{
            amount_cents: 50_000,
            payment_method: "credit_card",
            credit_card_id: Ecto.UUID.generate()
          },
          token1
        )

      assert r4.status == 422
      assert Jason.decode!(r4.resp_body)["errors"]["fields"]["credit_card_id"]

      # 5. cross-tenant account_id & credit_card_id (User 2 trying to use User 1's resources)
      r5 =
        json_req(
          :post,
          "/api/v1/projections/preview-purchase",
          %{amount_cents: 50_000, payment_method: "account", account_id: acc1_id},
          token2
        )

      assert r5.status == 422

      r6 =
        json_req(
          :post,
          "/api/v1/projections/preview-purchase",
          %{amount_cents: 50_000, payment_method: "credit_card", credit_card_id: card1_id},
          token2
        )

      assert r6.status == 422
    end
  end
end
