defmodule FinVistaWeb.Router do
  @moduledoc """
  Root HTTP router for FinVista API v1 with OWASP security headers,
  origin-whitelisted CORS, rate limiting, payload size caps, and HttpOnly session cookies.
  """

  use Plug.Router
  alias FinVista.Accounts
  alias FinVista.Auth.Token
  alias FinVistaWeb.JSON

  @cookie_name "finvista_session"
  @cookie_max_age 60 * 60 * 24 * 7

  plug FinVistaWeb.Plugs.SecurityHeaders
  plug FinVistaWeb.Plugs.CORS
  plug FinVistaWeb.Plugs.RateLimit
  plug Plug.Logger, log: :debug
  plug :match

  plug Plug.Parsers,
    parsers: [:json],
    pass: ["application/json"],
    json_decoder: Jason,
    length: 1_000_000

  plug :dispatch

  get "/health" do
    JSON.send_json(conn, 200, %{status: "ok", service: "finvista-api"})
  end

  # ---- PUBLIC AUTH ROUTES (FV-003) ----
  post "/api/v1/auth/register" do
    case Accounts.register_user(conn.body_params) do
      {:ok, user} ->
        token = Token.sign(user.id)

        conn
        |> put_session_cookie(token)
        |> JSON.send_json(201, %{data: %{user: JSON.user(user), token: token}})

      {:error, reason} ->
        JSON.send_error(conn, reason)
    end
  end

  post "/api/v1/auth/login" do
    email = conn.body_params["email"]
    password = conn.body_params["password"]

    case Accounts.authenticate_user(email, password) do
      {:ok, user} ->
        token = Token.sign(user.id)

        conn
        |> put_session_cookie(token)
        |> JSON.send_json(200, %{data: %{user: JSON.user(user), token: token}})

      {:error, :invalid_credentials} ->
        JSON.send_error(conn, :invalid_credentials)
    end
  end

  post "/api/v1/auth/logout" do
    conn = fetch_cookies(conn)

    token =
      case get_req_header(conn, "authorization") do
        ["Bearer " <> t] -> t
        _ -> conn.req_cookies[@cookie_name]
      end

    Token.revoke(token)

    conn
    |> delete_resp_cookie(@cookie_name, cookie_opts())
    |> send_resp(204, "")
  end

  # ---- PROTECTED API v1 ----
  forward "/api/v1", to: FinVistaWeb.ProtectedRouter

  match _ do
    JSON.send_error(conn, :not_found)
  end

  defp put_session_cookie(conn, token) do
    put_resp_cookie(conn, @cookie_name, token, cookie_opts())
  end

  defp cookie_opts do
    secure? = Application.get_env(:fin_vista, :secure_cookies, false)

    [
      http_only: true,
      secure: secure?,
      same_site: if(secure?, do: "Strict", else: "Lax"),
      max_age: @cookie_max_age,
      path: "/"
    ]
  end
end
