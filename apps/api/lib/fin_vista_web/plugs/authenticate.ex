defmodule FinVistaWeb.Plugs.Authenticate do
  @moduledoc """
  Enforces JWT authentication via either:
  1. `HttpOnly` cookie `finvista_session` (browser clients — XSS resistant)
  2. `Authorization: Bearer <token>` header (API clients / CLI)
  Assigns `:current_user` for strict multi-tenant scoping.
  """

  import Plug.Conn
  alias FinVista.Accounts
  alias FinVista.Auth.Token

  @cookie_name "finvista_session"

  def init(opts), do: opts

  def call(conn, _opts) do
    conn = fetch_cookies(conn)

    with token when is_binary(token) <- extract_token(conn),
         {:ok, user_id} <- Token.verify(token),
         %Accounts.User{} = user <- Accounts.get_user(user_id) do
      assign(conn, :current_user, user)
    else
      _ ->
        conn
        |> put_resp_content_type("application/json")
        |> send_resp(401, Jason.encode!(%{errors: %{detail: "Não autorizado"}}))
        |> halt()
    end
  end

  defp extract_token(conn) do
    case get_req_header(conn, "authorization") do
      ["Bearer " <> token] -> token
      _ -> conn.req_cookies[@cookie_name]
    end
  end
end
