defmodule FinVistaWeb.CardBillPaymentsTest do
  use FinVista.DataCase, async: false
  import Plug.Test
  import Plug.Conn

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

  defp register_and_login(email) do
    conn =
      json_req(
        :post,
        "/api/v1/auth/register",
        %{email: email, name: "Teste Fatura", password: "password123"},
        nil
      )

    assert conn.status == 201
    %{"data" => %{"token" => token, "user" => user}} = Jason.decode!(conn.resp_body)
    {token, user}
  end

  describe "Credit Card Bill Payments" do
    test "pays a bill atomically debiting account, freeing card limit, updating status, and supports reversal" do
      {token, _user} = register_and_login("billpay@finvista.app")

      # 1. Create bank account with R$ 5.000,00
      acc_conn =
        json_req(
          :post,
          "/api/v1/accounts",
          %{
            name: "Conta Itaú",
            institution: "Itaú",
            type: "checking",
            balance_cents: 500_000,
            include_in_liquidity: true
          },
          token
        )

      assert acc_conn.status == 201
      account_id = Jason.decode!(acc_conn.resp_body)["data"]["id"]

      # 2. Create credit card with R$ 10.000,00 limit
      card_conn =
        json_req(
          :post,
          "/api/v1/credit_cards",
          %{
            name: "Nubank Ultravioleta",
            institution: "Nubank",
            brand: "Mastercard",
            limit_cents: 1_000_000,
            closing_day: 24,
            due_day: 1,
            default_payment_account_id: account_id
          },
          token
        )

      assert card_conn.status == 201
      card_id = Jason.decode!(card_conn.resp_body)["data"]["id"]

      # 3. Get a category and add a R$ 1.200,00 credit card expense in 2026-12
      cats_conn = json_req(:get, "/api/v1/categories", nil, token)
      expense_cat =
        Jason.decode!(cats_conn.resp_body)["data"]
        |> Enum.find(&(&1["type"] == "expense"))

      tx_conn =
        json_req(
          :post,
          "/api/v1/transactions",
          %{
            description: "Supermercado",
            amount_cents: 120_000,
            type: "expense",
            occurred_on: "2026-11-10",
            billing_month: "2026-12",
            category_id: expense_cat["id"],
            credit_card_id: card_id,
            status: "pending"
          },
          token
        )

      assert tx_conn.status == 201
      tx_id = Jason.decode!(tx_conn.resp_body)["data"]["id"]

      # Verify card summary before payment
      card_before =
        json_req(:get, "/api/v1/credit_cards/#{card_id}?month=2026-12", nil, token)
        |> then(&Jason.decode!(&1.resp_body)["data"])

      assert card_before["used_limit_cents"] == 120_000
      assert card_before["current_bill_cents"] == 120_000
      assert card_before["current_bill_paid_cents"] == 0
      assert card_before["current_bill_remaining_cents"] == 120_000
      assert hd(card_before["upcoming_bills"])["status"] == "open"

      # 4. Pay R$ 500,00 partially
      partial_conn =
        json_req(
          :post,
          "/api/v1/credit_cards/#{card_id}/bill_payments",
          %{
            account_id: account_id,
            billing_month: "2026-12",
            amount_cents: 50_000,
            paid_on: "2026-12-01"
          },
          token
        )

      assert partial_conn.status == 201
      partial_id = Jason.decode!(partial_conn.resp_body)["data"]["id"]

      # Account balance should now be R$ 4.500,00
      accs_after_partial =
        json_req(:get, "/api/v1/accounts", nil, token)
        |> then(&Jason.decode!(&1.resp_body)["data"])

      assert Enum.find(accs_after_partial, &(&1["id"] == account_id))["balance_cents"] == 450_000

      card_after_partial =
        json_req(:get, "/api/v1/credit_cards/#{card_id}?month=2026-12", nil, token)
        |> then(&Jason.decode!(&1.resp_body)["data"])

      assert card_after_partial["used_limit_cents"] == 70_000
      assert card_after_partial["current_bill_paid_cents"] == 50_000
      assert card_after_partial["current_bill_remaining_cents"] == 70_000
      assert hd(card_after_partial["upcoming_bills"])["status"] == "partial"

      # 5. Pay remaining R$ 700,00
      rest_conn =
        json_req(
          :post,
          "/api/v1/credit_cards/#{card_id}/bill_payments",
          %{
            account_id: account_id,
            billing_month: "2026-12",
            amount_cents: 70_000,
            paid_on: "2026-12-01"
          },
          token
        )

      assert rest_conn.status == 201

      card_after_full =
        json_req(:get, "/api/v1/credit_cards/#{card_id}?month=2026-12", nil, token)
        |> then(&Jason.decode!(&1.resp_body)["data"])

      assert card_after_full["used_limit_cents"] == 0
      assert card_after_full["available_limit_cents"] == 1_000_000
      assert card_after_full["current_bill_remaining_cents"] == 0
      assert hd(card_after_full["upcoming_bills"])["status"] == "paid"

      # 5a. Pending transaction in that billing_month is automatically marked as cleared
      tx_after_pay =
        json_req(:get, "/api/v1/transactions/#{tx_id}", nil, token)
        |> then(&Jason.decode!(&1.resp_body)["data"])

      assert tx_after_pay["status"] == "cleared"

      # 5b. Attempting to pay the same already-paid bill again is rejected with 422
      dup_conn =
        json_req(
          :post,
          "/api/v1/credit_cards/#{card_id}/bill_payments",
          %{
            account_id: account_id,
            billing_month: "2026-12",
            amount_cents: 10_000,
            paid_on: "2026-12-01"
          },
          token
        )

      assert dup_conn.status == 422
      assert Jason.decode!(dup_conn.resp_body)["errors"]["detail"] =~ "totalmente paga"

      # 6. List payments returns both
      list_conn = json_req(:get, "/api/v1/card_bill_payments?credit_card_id=#{card_id}", nil, token)
      assert list_conn.status == 200
      assert length(Jason.decode!(list_conn.resp_body)["data"]) == 2

      # 7. Multi-tenant isolation: another user cannot delete this payment
      {other_token, _} = register_and_login("other@finvista.app")
      forbidden = json_req(:delete, "/api/v1/card_bill_payments/#{partial_id}", nil, other_token)
      assert forbidden.status == 404

      # 8. Reversing partial payment refunds R$ 500,00 to account
      del_conn = json_req(:delete, "/api/v1/card_bill_payments/#{partial_id}", nil, token)
      assert del_conn.status == 204

      accs_after_refund =
        json_req(:get, "/api/v1/accounts", nil, token)
        |> then(&Jason.decode!(&1.resp_body)["data"])

      # Started at 500_000, paid 50_000 + 70_000 = 380_000, refunded 50_000 => 430_000
      assert Enum.find(accs_after_refund, &(&1["id"] == account_id))["balance_cents"] == 430_000
    end

    test "rejects paying a credit card bill from a debt account" do
      {token, _} = register_and_login("debtpay@finvista.app")

      debt_conn =
        json_req(
          :post,
          "/api/v1/accounts",
          %{
            name: "Financiamento",
            institution: "Banco",
            type: "debt",
            balance_cents: 100_000,
            include_in_liquidity: false
          },
          token
        )

      debt_id = Jason.decode!(debt_conn.resp_body)["data"]["id"]

      card_conn =
        json_req(
          :post,
          "/api/v1/credit_cards",
          %{
            name: "Cartão Teste",
            institution: "Banco",
            brand: "Visa",
            limit_cents: 500_000,
            closing_day: 20,
            due_day: 1
          },
          token
        )

      card_id = Jason.decode!(card_conn.resp_body)["data"]["id"]

      pay_conn =
        json_req(
          :post,
          "/api/v1/credit_cards/#{card_id}/bill_payments",
          %{
            account_id: debt_id,
            billing_month: "2026-12",
            amount_cents: 10_000,
            paid_on: "2026-12-01"
          },
          token
        )

      assert pay_conn.status == 422
    end

    test "updates an existing bill payment atomically on increase, decrease, zeroing, and enforces multi-tenant isolation" do
      {token, _user} = register_and_login("reconcile@finvista.app")

      # 1. Create bank account with R$ 5.000,00
      acc_conn =
        json_req(
          :post,
          "/api/v1/accounts",
          %{
            name: "Conta Principal",
            institution: "Itaú",
            type: "checking",
            balance_cents: 500_000,
            include_in_liquidity: true
          },
          token
        )

      account_id = Jason.decode!(acc_conn.resp_body)["data"]["id"]

      # 2. Create credit card
      card_conn =
        json_req(
          :post,
          "/api/v1/credit_cards",
          %{
            name: "Nubank",
            institution: "Nubank",
            brand: "Mastercard",
            limit_cents: 1_000_000,
            closing_day: 24,
            due_day: 1,
            default_payment_account_id: account_id
          },
          token
        )

      card_id = Jason.decode!(card_conn.resp_body)["data"]["id"]

      cats_conn = json_req(:get, "/api/v1/categories", nil, token)

      expense_cat =
        Jason.decode!(cats_conn.resp_body)["data"]
        |> Enum.find(&(&1["type"] == "expense"))

      # 3. Create R$ 1.000,00 expense in 2026-12 and pay it in full
      tx_conn =
        json_req(
          :post,
          "/api/v1/transactions",
          %{
            description: "Compra inicial",
            amount_cents: 100_000,
            type: "expense",
            occurred_on: "2026-11-10",
            billing_month: "2026-12",
            category_id: expense_cat["id"],
            credit_card_id: card_id,
            status: "pending"
          },
          token
        )

      assert tx_conn.status == 201
      tx_id = Jason.decode!(tx_conn.resp_body)["data"]["id"]

      pay_conn =
        json_req(
          :post,
          "/api/v1/credit_cards/#{card_id}/bill_payments",
          %{
            account_id: account_id,
            billing_month: "2026-12",
            amount_cents: 100_000,
            paid_on: "2026-12-01"
          },
          token
        )

      assert pay_conn.status == 201
      payment_id = Jason.decode!(pay_conn.resp_body)["data"]["id"]

      # Account balance is now 400_000
      assert Enum.find(
               Jason.decode!(json_req(:get, "/api/v1/accounts", nil, token).resp_body)["data"],
               &(&1["id"] == account_id)
             )["balance_cents"] == 400_000

      # 4. Multi-tenant isolation: another user cannot patch this payment
      {other_token, _} = register_and_login("other-reconcile@finvista.app")

      forbidden =
        json_req(:patch, "/api/v1/card_bill_payments/#{payment_id}", %{amount_cents: 120_000}, other_token)

      assert forbidden.status == 404

      # 5. Negative amount is rejected with 422
      invalid =
        json_req(:patch, "/api/v1/card_bill_payments/#{payment_id}", %{amount_cents: -500}, token)

      assert invalid.status == 422

      # 6. Edit transaction up to R$ 1.250,00 and increase payment atomically (+25_000)
      upd_tx =
        json_req(:patch, "/api/v1/transactions/#{tx_id}", %{amount_cents: 125_000, status: "pending"}, token)

      assert upd_tx.status == 200

      inc_conn =
        json_req(:patch, "/api/v1/card_bill_payments/#{payment_id}", %{amount_cents: 125_000}, token)

      assert inc_conn.status == 200
      assert Jason.decode!(inc_conn.resp_body)["data"]["amount_cents"] == 125_000

      # Account balance should be 500_000 - 125_000 = 375_000
      assert Enum.find(
               Jason.decode!(json_req(:get, "/api/v1/accounts", nil, token).resp_body)["data"],
               &(&1["id"] == account_id)
             )["balance_cents"] == 375_000

      # Transaction should be cleared again since bill is fully paid
      assert Jason.decode!(json_req(:get, "/api/v1/transactions/#{tx_id}", nil, token).resp_body)["data"]["status"] ==
               "cleared"

      # 7. Reduce transaction to R$ 800,00 and decrease payment atomically (refunds 45_000)
      dec_conn =
        json_req(:patch, "/api/v1/card_bill_payments/#{payment_id}", %{amount_cents: 80_000}, token)

      assert dec_conn.status == 200
      assert Jason.decode!(dec_conn.resp_body)["data"]["amount_cents"] == 80_000

      # Account balance should be 500_000 - 80_000 = 420_000
      assert Enum.find(
               Jason.decode!(json_req(:get, "/api/v1/accounts", nil, token).resp_body)["data"],
               &(&1["id"] == account_id)
             )["balance_cents"] == 420_000

      # 8. Zeroing payment (amount_cents: 0) removes the payment and refunds remaining 80_000
      zero_conn =
        json_req(:patch, "/api/v1/card_bill_payments/#{payment_id}", %{amount_cents: 0}, token)

      assert zero_conn.status == 204

      # Account balance restored to 500_000
      assert Enum.find(
               Jason.decode!(json_req(:get, "/api/v1/accounts", nil, token).resp_body)["data"],
               &(&1["id"] == account_id)
             )["balance_cents"] == 500_000

      # Payment no longer exists
      list_conn = json_req(:get, "/api/v1/card_bill_payments?credit_card_id=#{card_id}", nil, token)
      assert Jason.decode!(list_conn.resp_body)["data"] == []
    end
  end
end
