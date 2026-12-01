defmodule FinVistaWeb.ProtectedRouter do
  @moduledoc """
  Authenticated REST API v1 routes (strictly scoped to `conn.assigns.current_user`).
  """

  use Plug.Router
  alias FinVista.Finance
  alias FinVistaWeb.JSON

  plug FinVistaWeb.Plugs.Authenticate
  plug :match
  plug :dispatch

  get "/auth/me" do
    JSON.send_json(conn, 200, %{data: JSON.user(conn.assigns.current_user)})
  end

  get "/categories" do
    cats = Finance.list_categories(conn.assigns.current_user.id)
    JSON.send_json(conn, 200, %{data: Enum.map(cats, &JSON.category/1)})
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
      {:ok, card_summary} -> JSON.send_json(conn, 200, %{data: JSON.credit_card_summary(card_summary)})
      {:error, reason} -> JSON.send_error(conn, reason)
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

  # ---- TRANSACTIONS & INSTALLMENTS (FV-006 / FV-007) ----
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

  match _ do
    JSON.send_error(conn, :not_found)
  end
end
