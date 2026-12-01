defmodule FinVista.Auth.Token do
  @moduledoc """
  Compact HS256 JWT signer and verifier using OTP `:crypto`, `Jason`,
  and `jti`-based revocation checking via `FinVista.Security.TokenBlacklist`.
  """

  alias FinVista.Security.TokenBlacklist

  @default_ttl_seconds 60 * 60 * 24

  def sign(user_id, opts \\ []) when is_binary(user_id) do
    ttl = Keyword.get(opts, :ttl, @default_ttl_seconds)
    now = System.system_time(:second)

    header = %{"alg" => "HS256", "typ" => "JWT"}

    payload = %{
      "sub" => user_id,
      "jti" => Ecto.UUID.generate(),
      "iat" => now,
      "exp" => now + ttl
    }

    signing_input = "#{encode_json(header)}.#{encode_json(payload)}"
    signature = hmac_sign(signing_input)

    "#{signing_input}.#{Base.url_encode64(signature, padding: false)}"
  end

  def verify(token) when is_binary(token) do
    with {:ok, %{"sub" => user_id, "jti" => jti, "exp" => exp}} <- decode_and_verify_claims(token),
         true <- exp > System.system_time(:second),
         false <- TokenBlacklist.revoked?(jti) do
      {:ok, user_id}
    else
      true -> {:error, :revoked_token}
      _ -> {:error, :invalid_token}
    end
  end

  def verify(_), do: {:error, :invalid_token}

  def revoke(token) when is_binary(token) do
    case decode_and_verify_claims(token) do
      {:ok, %{"jti" => jti, "exp" => exp}} -> TokenBlacklist.revoke(jti, exp)
      _ -> :ok
    end
  end

  def revoke(_), do: :ok

  defp decode_and_verify_claims(token) do
    case String.split(token, ".") do
      [header_b64, payload_b64, sig_b64] ->
        signing_input = "#{header_b64}.#{payload_b64}"
        expected_sig = hmac_sign(signing_input)

        with {:ok, actual_sig} <- Base.url_decode64(sig_b64, padding: false),
             true <- Plug.Crypto.secure_compare(actual_sig, expected_sig),
             {:ok, payload_json} <- Base.url_decode64(payload_b64, padding: false),
             {:ok, claims} <- Jason.decode(payload_json) do
          {:ok, claims}
        else
          _ -> {:error, :invalid_token}
        end

      _ ->
        {:error, :invalid_token}
    end
  end

  defp encode_json(map) do
    map |> Jason.encode!() |> Base.url_encode64(padding: false)
  end

  defp hmac_sign(data) do
    :crypto.mac(:hmac, :sha256, secret(), data)
  end

  defp secret do
    Application.get_env(:fin_vista, :jwt_secret, "finvista_dev_secret_change_in_production_64bytes")
  end
end
