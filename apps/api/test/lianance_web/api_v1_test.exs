defmodule LiananceWeb.ApiV1Test do
  use Lianance.DataCase, async: false
  import Plug.Test
  import Plug.Conn

  alias LiananceWeb.Router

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

  defp register_and_login(email, name \\ "Usuário Teste") do
    conn =
      json_req(:post, "/api/v1/auth/register", %{
        email: email,
        name: name,
        password: "password123"
      }, nil)

    assert conn.status == 201
    %{"data" => %{"token" => token, "user" => user}} = Jason.decode!(conn.resp_body)
    {token, user}
  end

  describe "Issue #1 (FV-003) Auth & Multi-Tenant Isolation" do
    test "registers user, validates password length, authenticates and blocks invalid credentials" do
      bad_conn =
        json_req(:post, "/api/v1/auth/register", %{
          email: "short@lianance.app",
          name: "Curto",
          password: "123"
        }, nil)

      assert bad_conn.status == 422

      {token, user} = register_and_login("alice@lianance.app", "Alice")
      assert user["email"] == "alice@lianance.app"

      me = json_req(:get, "/api/v1/auth/me", nil, token)
      assert me.status == 200

      login_ok =
        json_req(:post, "/api/v1/auth/login", %{
          email: "alice@lianance.app",
          password: "password123"
        }, nil)

      assert login_ok.status == 200

      login_bad =
        json_req(:post, "/api/v1/auth/login", %{
          email: "alice@lianance.app",
          password: "wrongpassword"
        }, nil)

      assert login_bad.status == 401
    end

    test "enforces strict multi-tenant isolation returning 404 for another user's resources" do
      {token_a, _} = register_and_login("user_a@lianance.app", "User A")
      {token_b, _} = register_and_login("user_b@lianance.app", "User B")

      create_acc =
        json_req(
          :post,
          "/api/v1/accounts",
          %{name: "Conta A", institution: "Itaú", type: "checking", balance_cents: 500_000},
          token_a
        )

      assert create_acc.status == 201
      %{"data" => %{"id" => acc_id}} = Jason.decode!(create_acc.resp_body)

      # User B tries to update or archive User A's account -> must receive 404
      cross_patch = json_req(:patch, "/api/v1/accounts/#{acc_id}", %{balance_cents: 0}, token_b)
      assert cross_patch.status == 404

      cross_del = json_req(:delete, "/api/v1/accounts/#{acc_id}", nil, token_b)
      assert cross_del.status == 404
    end
  end

  describe "Issue #2 (FV-004) Accounts, Net Worth & Logical Archiving" do
    test "computes net_worth = assets - debt, liquidity, reconciliation and archive" do
      {token, _} = register_and_login("patrimonio@lianance.app")

      assert json_req(:post, "/api/v1/accounts", %{
               name: "Conta Corrente",
               institution: "Itaú",
               type: "checking",
               balance_cents: 500_000,
               include_in_liquidity: true
             }, token).status == 201

      assert json_req(:post, "/api/v1/accounts", %{
               name: "Investimentos",
               institution: "XP",
               type: "investment",
               balance_cents: 2_000_000,
               include_in_liquidity: false
             }, token).status == 201

      debt_res =
        json_req(:post, "/api/v1/accounts", %{
          name: "Financiamento",
          institution: "Santander",
          type: "debt",
          balance_cents: 800_000,
          include_in_liquidity: false
        }, token)

      assert debt_res.status == 201
      %{"data" => %{"id" => debt_id}} = Jason.decode!(debt_res.resp_body)

      list_res = json_req(:get, "/api/v1/accounts", nil, token)
      assert list_res.status == 200
      %{"meta" => %{"summary" => summary}} = Jason.decode!(list_res.resp_body)

      assert summary["assets_cents"] == 2_500_000
      assert summary["debt_cents"] == 800_000
      assert summary["net_worth_cents"] == 1_700_000
      assert summary["liquid_balance_cents"] == 500_000

      # Logical archive
      arch_res = json_req(:delete, "/api/v1/accounts/#{debt_id}", nil, token)
      assert arch_res.status == 200
      assert Jason.decode!(arch_res.resp_body)["data"]["archived_at"] != nil
    end
  end

  describe "Issues #3 & #4 (FV-005 / FV-006) Credit Cards & Atomic Installments" do
    test "creates 3x installment purchase with exact cent remainder, projects 4 invoices, and deletes group atomically" do
      {token, _} = register_and_login("cards@lianance.app")

      %{"data" => categories} = Jason.decode!(json_req(:get, "/api/v1/categories", nil, token).resp_body)
      expense_cat = Enum.find(categories, &(&1["type"] == "expense"))

      card_res =
        json_req(:post, "/api/v1/credit_cards", %{
          name: "Nubank Ultravioleta",
          institution: "Nubank",
          brand: "Mastercard",
          limit_cents: 1_000_000,
          closing_day: 24,
          due_day: 1
        }, token)

      assert card_res.status == 201
      %{"data" => %{"id" => card_id}} = Jason.decode!(card_res.resp_body)

      # Purchase R$ 1.000,00 in 3x on 2026-05-10 -> billing months: 2026-06, 2026-07, 2026-08
      inst_res =
        json_req(:post, "/api/v1/transactions", %{
          description: "Notebook Dell",
          amount_cents: 100_000,
          type: "expense",
          occurred_on: "2026-05-10",
          category_id: expense_cat["id"],
          credit_card_id: card_id,
          total_installments: 3
        }, token)

      assert inst_res.status == 201
      %{"data" => %{"transactions" => txs}} = Jason.decode!(inst_res.resp_body)
      assert length(txs) == 3
      assert Enum.map(txs, & &1["amount_cents"]) == [33_334, 33_333, 33_333]
      assert Enum.map(txs, & &1["billing_month"]) == ["2026-06", "2026-07", "2026-08"]

      # Check card summary anchored at 2026-06
      card_summary_res = json_req(:get, "/api/v1/credit_cards/#{card_id}?month=2026-06", nil, token)
      assert card_summary_res.status == 200
      %{"data" => card_data} = Jason.decode!(card_summary_res.resp_body)
      assert card_data["used_limit_cents"] == 100_000
      assert card_data["available_limit_cents"] == 900_000
      assert length(card_data["upcoming_bills"]) == 4
      assert Enum.map(card_data["upcoming_bills"], & &1["amount_cents"]) == [33_334, 33_333, 33_333, 0]

      # Delete entire installment group atomically
      first_tx_id = hd(txs)["id"]
      del_res = json_req(:delete, "/api/v1/transactions/#{first_tx_id}?delete_group=true", nil, token)
      assert del_res.status == 204

      remaining = Jason.decode!(json_req(:get, "/api/v1/transactions", nil, token).resp_body)["data"]
      assert remaining == []
    end
  end

  describe "Issue #5 (FV-007) Transactions Atomic Balance Updates & Filtering" do
    test "updates account balance atomically on cleared, skips on pending, updates on toggle, reverts on delete" do
      {token, _} = register_and_login("ledger@lianance.app")

      %{"data" => categories} = Jason.decode!(json_req(:get, "/api/v1/categories", nil, token).resp_body)
      expense_cat = Enum.find(categories, &(&1["type"] == "expense"))

      %{"data" => %{"id" => acc_id}} =
        Jason.decode!(
          json_req(:post, "/api/v1/accounts", %{
            name: "Conta Principal",
            institution: "Itaú",
            type: "checking",
            balance_cents: 100_000
          }, token).resp_body
        )

      # 1. Cleared expense of R$ 250,00 -> balance becomes 75_000
      tx1_res =
        json_req(:post, "/api/v1/transactions", %{
          description: "Supermercado",
          amount_cents: 25_000,
          type: "expense",
          status: "cleared",
          occurred_on: "2026-05-12",
          category_id: expense_cat["id"],
          account_id: acc_id
        }, token)

      assert tx1_res.status == 201
      tx1_id = Jason.decode!(tx1_res.resp_body)["data"]["id"]

      acc_after_1 = hd(Jason.decode!(json_req(:get, "/api/v1/accounts", nil, token).resp_body)["data"])
      assert acc_after_1["balance_cents"] == 75_000

      # 2. Pending expense of R$ 150,00 -> balance stays 75_000
      tx2_res =
        json_req(:post, "/api/v1/transactions", %{
          description: "Dentista Agendado",
          amount_cents: 15_000,
          type: "expense",
          status: "pending",
          occurred_on: "2026-05-20",
          category_id: expense_cat["id"],
          account_id: acc_id
        }, token)

      assert tx2_res.status == 201
      tx2_id = Jason.decode!(tx2_res.resp_body)["data"]["id"]

      acc_after_2 = hd(Jason.decode!(json_req(:get, "/api/v1/accounts", nil, token).resp_body)["data"])
      assert acc_after_2["balance_cents"] == 75_000

      # 3. Mark pending as cleared -> balance becomes 60_000
      assert json_req(:patch, "/api/v1/transactions/#{tx2_id}", %{status: "cleared"}, token).status == 200
      acc_after_3 = hd(Jason.decode!(json_req(:get, "/api/v1/accounts", nil, token).resp_body)["data"])
      assert acc_after_3["balance_cents"] == 60_000

      # 4. Filter by search term
      search_res = json_req(:get, "/api/v1/transactions?search=dentista", nil, token)
      assert length(Jason.decode!(search_res.resp_body)["data"]) == 1

      # 5. Delete cleared tx1 (25_000) -> balance reverts to 85_000
      assert json_req(:delete, "/api/v1/transactions/#{tx1_id}", nil, token).status == 204
      acc_after_4 = hd(Jason.decode!(json_req(:get, "/api/v1/accounts", nil, token).resp_body)["data"])
      assert acc_after_4["balance_cents"] == 85_000
    end

    test "persists, updates, clears and validates transaction notes" do
      {token, _} = register_and_login("notes@lianance.app")

      %{"data" => categories} = Jason.decode!(json_req(:get, "/api/v1/categories", nil, token).resp_body)
      expense_cat = Enum.find(categories, &(&1["type"] == "expense"))

      %{"data" => %{"id" => acc_id}} =
        Jason.decode!(
          json_req(:post, "/api/v1/accounts", %{
            name: "Conta Notas",
            institution: "Nubank",
            type: "checking",
            balance_cents: 50_000
          }, token).resp_body
        )

      create_res =
        json_req(:post, "/api/v1/transactions", %{
          description: "Almoço equipe",
          amount_cents: 8_500,
          type: "expense",
          status: "cleared",
          occurred_on: "2026-05-15",
          category_id: expense_cat["id"],
          account_id: acc_id,
          notes: "  Reembolsável pela empresa  "
        }, token)

      assert create_res.status == 201
      %{"data" => created} = Jason.decode!(create_res.resp_body)
      assert created["notes"] == "Reembolsável pela empresa"

      # Update notes
      update_res =
        json_req(:patch, "/api/v1/transactions/#{created["id"]}", %{
          notes: "Reembolso aprovado"
        }, token)

      assert update_res.status == 200
      assert Jason.decode!(update_res.resp_body)["data"]["notes"] == "Reembolso aprovado"

      # Clear notes with whitespace
      clear_res =
        json_req(:patch, "/api/v1/transactions/#{created["id"]}", %{
          notes: "   "
        }, token)

      assert clear_res.status == 200
      assert Jason.decode!(clear_res.resp_body)["data"]["notes"] == nil

      # Reject notes exceeding 500 characters
      too_long = String.duplicate("a", 501)

      invalid_res =
        json_req(:patch, "/api/v1/transactions/#{created["id"]}", %{
          notes: too_long
        }, token)

      assert invalid_res.status == 422
      assert Jason.decode!(invalid_res.resp_body)["errors"]["detail"] =~ "Observação"
    end
  end
end
