defmodule FinVistaWeb.Plugs.RateLimit do
  @moduledoc """
  Plug enforcing per-IP rate limiting (stricter on `/api/v1/auth/*`).
  """

  import Plug.Conn
  alias FinVista.Security.RateLimiter

  def init(opts), do: opts

  def call(conn, opts) do
    if Application.get_env(:fin_vista, :rate_limit_enabled, true) do
      ip = client_ip(conn)
      is_auth = String.starts_with?(conn.request_path, "/api/v1/auth")
      bucket = if is_auth, do: :auth, else: :api

      limit =
        if is_auth,
          do: Keyword.get(opts, :auth_limit, Application.get_env(:fin_vista, :auth_rate_limit, 15)),
          else: Keyword.get(opts, :api_limit, Application.get_env(:fin_vista, :api_rate_limit, 180))

      case RateLimiter.check_rate(bucket, ip, limit, 60) do
        :ok ->
          conn

        {:error, retry_after} ->
          conn
          |> put_resp_header("retry-after", Integer.to_string(retry_after))
          |> put_resp_content_type("application/json")
          |> send_resp(
            429,
            Jason.encode!(%{
              errors: %{detail: "Muitas requisições. Tente novamente em #{retry_after}s."}
            })
          )
          |> halt()
      end
    else
      conn
    end
  end

  defp client_ip(conn) do
    if Application.get_env(:fin_vista, :trust_proxy, false) do
      case get_req_header(conn, "x-forwarded-for") do
        [forwarded | _] -> forwarded |> String.split(",") |> hd() |> String.trim()
        _ -> conn.remote_ip |> :inet.ntoa() |> to_string()
      end
    else
      conn.remote_ip |> :inet.ntoa() |> to_string()
    end
  end
end
