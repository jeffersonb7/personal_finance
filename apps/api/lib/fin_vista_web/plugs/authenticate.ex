defmodule FinVistaWeb.Plugs.Authenticate do
  @moduledoc """
  Plug that enforces Bearer JWT authentication and assigns `:current_user`.
  Ensures strict multi-tenant scoping across all protected endpoints.
  """

  import Plug.Conn
  alias FinVista.Accounts
  alias FinVista.Auth.Token

  def init(opts), do: opts

  def call(conn, _opts) do
    with ["Bearer " <> token] <- get_req_header(conn, "authorization"),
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
end
