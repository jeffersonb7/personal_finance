defmodule FinVistaWeb.Router do
  @moduledoc """
  Root HTTP router for FinVista API v1.
  """

  use Plug.Router
  alias FinVista.Accounts
  alias FinVista.Auth.Token
  alias FinVistaWeb.JSON

  plug FinVistaWeb.Plugs.CORS
  plug Plug.Logger, log: :debug
  plug :match
  plug Plug.Parsers, parsers: [:json], pass: ["application/json"], json_decoder: Jason
  plug :dispatch

  get "/health" do
    JSON.send_json(conn, 200, %{status: "ok", service: "finvista-api"})
  end

  # ---- PUBLIC AUTH ROUTES (FV-003) ----
  post "/api/v1/auth/register" do
    case Accounts.register_user(conn.body_params) do
      {:ok, user} ->
        token = Token.sign(user.id)
        JSON.send_json(conn, 201, %{data: %{user: JSON.user(user), token: token}})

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
        JSON.send_json(conn, 200, %{data: %{user: JSON.user(user), token: token}})

      {:error, :invalid_credentials} ->
        JSON.send_error(conn, :invalid_credentials)
    end
  end

  # ---- PROTECTED API v1 ----
  forward "/api/v1", to: FinVistaWeb.ProtectedRouter

  match _ do
    JSON.send_error(conn, :not_found)
  end
end
