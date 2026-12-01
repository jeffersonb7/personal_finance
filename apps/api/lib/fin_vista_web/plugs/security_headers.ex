defmodule FinVistaWeb.Plugs.SecurityHeaders do
  @moduledoc """
  Adds OWASP-recommended HTTP security headers to every API response.
  Prevents MIME sniffing, clickjacking, referrer leakage, and proxy/browser caching of financial data.
  """

  import Plug.Conn

  def init(opts), do: opts

  def call(conn, _opts) do
    conn =
      conn
      |> put_resp_header("x-content-type-options", "nosniff")
      |> put_resp_header("x-frame-options", "DENY")
      |> put_resp_header("referrer-policy", "no-referrer")
      |> put_resp_header("content-security-policy", "default-src 'none'; frame-ancestors 'none'")
      |> put_resp_header("permissions-policy", "geolocation=(), microphone=(), camera=()")
      |> put_resp_header("cache-control", "no-store")
      |> put_resp_header("pragma", "no-cache")

    if Application.get_env(:fin_vista, :enable_hsts, false) do
      put_resp_header(conn, "strict-transport-security", "max-age=31536000; includeSubDomains")
    else
      conn
    end
  end
end
