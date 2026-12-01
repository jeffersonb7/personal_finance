defmodule FinVistaWeb.Plugs.CORS do
  @moduledoc """
  Origin-whitelisted CORS plug supporting `Access-Control-Allow-Credentials: true`
  for HttpOnly session cookies.
  """
  import Plug.Conn

  def init(opts), do: opts

  def call(conn, _opts) do
    allowed = Application.get_env(:fin_vista, :cors_origins, ["http://localhost:5173", "http://127.0.0.1:5173"])
    origin = conn |> get_req_header("origin") |> List.first()

    conn =
      if origin && origin in allowed do
        conn
        |> put_resp_header("access-control-allow-origin", origin)
        |> put_resp_header("access-control-allow-credentials", "true")
        |> put_resp_header("vary", "origin")
      else
        conn
      end
      |> put_resp_header("access-control-allow-methods", "GET, POST, PATCH, PUT, DELETE, OPTIONS")
      |> put_resp_header("access-control-allow-headers", "authorization, content-type")

    if conn.method == "OPTIONS" do
      conn |> send_resp(204, "") |> halt()
    else
      conn
    end
  end
end
