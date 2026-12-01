defmodule FinVista.SecurityTest do
  use FinVista.DataCase, async: false
  import Plug.Test
  import Plug.Conn

  alias FinVista.Crypto.Vault
  alias FinVista.Security.RateLimiter
  alias FinVistaWeb.Router

  @opts Router.init([])

  defp json_req(method, path, body, extra_headers \\ []) do
    conn =
      case body do
        nil -> conn(method, path)
        map -> conn(method, path, Jason.encode!(map)) |> put_req_header("content-type", "application/json")
      end

    conn =
      Enum.reduce(extra_headers, conn, fn {k, v}, acc ->
        put_req_header(acc, k, v)
      end)

    Router.call(conn, @opts)
  end

  describe "AES-256-GCM Encryption at Rest (Vault & PostgreSQL)" do
    test "encrypts with random IV, decrypts accurately, and rejects tampered ciphertext" do
      plain = "Itaú Personnalité — Agência 1234"
      c1 = Vault.encrypt(plain)
      c2 = Vault.encrypt(plain)

      assert Vault.encrypted?(c1)
      assert c1 != c2
      refute String.contains?(c1, "Itaú")
      assert {:ok, ^plain} = Vault.decrypt(c1)
      assert {:error, :decryption_failed} = Vault.decrypt(c1 <> "X")
    end

    test "persists encrypted ciphertext in PostgreSQL for accounts.institution and transactions.notes" do
      reg =
        json_req(:post, "/api/v1/auth/register", %{
          email: "crypto@finvista.app",
          name: "Crypto User",
          password: "password123"
        })

      %{"data" => %{"token" => token}} = Jason.decode!(reg.resp_body)
      auth = [{"authorization", "Bearer #{token}"}]

      cats = Jason.decode!(json_req(:get, "/api/v1/categories", nil, auth).resp_body)["data"]
      exp_cat = Enum.find(cats, &(&1["type"] == "expense"))

      acc_res =
        json_req(
          :post,
          "/api/v1/accounts",
          %{name: "Principal", institution: "Banco Confidencial SA", type: "checking", balance_cents: 100_000},
          auth
        )

      acc_id = Jason.decode!(acc_res.resp_body)["data"]["id"]

      tx_res =
        json_req(
          :post,
          "/api/v1/transactions",
          %{
            description: "Transferência",
            amount_cents: 5_000,
            type: "expense",
            occurred_on: "2026-05-15",
            category_id: exp_cat["id"],
            account_id: acc_id,
            notes: "Nota médica sigilosa"
          },
          auth
        )

      tx_id = Jason.decode!(tx_res.resp_body)["data"]["id"]

      # Inspect RAW database columns via SQL to prove encryption at rest
      {:ok, %{rows: [[raw_inst]]}} =
        Repo.query("SELECT institution FROM accounts WHERE id = $1", [Ecto.UUID.dump!(acc_id)])

      {:ok, %{rows: [[raw_notes]]}} =
        Repo.query("SELECT notes FROM transactions WHERE id = $1", [Ecto.UUID.dump!(tx_id)])

      assert String.starts_with?(raw_inst, "enc:v1:")
      refute String.contains?(raw_inst, "Confidencial")
      assert String.starts_with?(raw_notes, "enc:v1:")
      refute String.contains?(raw_notes, "sigilosa")

      # API response transparently returns decrypted plaintext to authenticated owner
      fetched_tx = Jason.decode!(json_req(:get, "/api/v1/transactions/#{tx_id}", nil, auth).resp_body)["data"]
      assert fetched_tx["notes"] == "Nota médica sigilosa"
    end
  end

  describe "OWASP Security Headers, HttpOnly Cookie Auth & Rate Limiting" do
    test "sets OWASP security headers and HttpOnly session cookie on login/logout" do
      reg =
        json_req(:post, "/api/v1/auth/register", %{
          email: "cookie@finvista.app",
          name: "Cookie User",
          password: "password123"
        })

      assert reg.status == 201
      assert get_resp_header(reg, "x-frame-options") == ["DENY"]
      assert get_resp_header(reg, "x-content-type-options") == ["nosniff"]
      assert get_resp_header(reg, "cache-control") == ["no-store"]

      cookie = reg.resp_cookies["finvista_session"]
      assert cookie.http_only == true
      assert is_binary(cookie.value)

      # Authenticate using ONLY the HttpOnly cookie (no Authorization header)
      me_conn =
        conn(:get, "/api/v1/auth/me")
        |> put_req_cookie("finvista_session", cookie.value)
        |> Router.call(@opts)

      assert me_conn.status == 200
      assert Jason.decode!(me_conn.resp_body)["data"]["email"] == "cookie@finvista.app"

      # Logout clears the cookie
      logout_conn = json_req(:post, "/api/v1/auth/logout", nil)
      assert logout_conn.status == 204
      assert logout_conn.resp_cookies["finvista_session"].max_age == 0
    end

    test "blocks brute-force auth attempts with 429 Too Many Requests" do
      Application.put_env(:fin_vista, :rate_limit_enabled, true)
      Application.put_env(:fin_vista, :auth_rate_limit, 3)
      RateLimiter.reset()

      on_exit(fn ->
        Application.put_env(:fin_vista, :rate_limit_enabled, false)
        Application.delete_env(:fin_vista, :auth_rate_limit)
        RateLimiter.reset()
      end)

      for _ <- 1..3 do
        res = json_req(:post, "/api/v1/auth/login", %{email: "x@x.com", password: "bad"})
        assert res.status == 401
      end

      blocked = json_req(:post, "/api/v1/auth/login", %{email: "x@x.com", password: "bad"})
      assert blocked.status == 429
      assert get_resp_header(blocked, "retry-after") != []
    end
  end
end
