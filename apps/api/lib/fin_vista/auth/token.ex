defmodule FinVista.Auth.Token do
  @moduledoc """
  Compact HS256 JWT signer and verifier using OTP `:crypto` and `Jason`.
  """

  @default_ttl_seconds 60 * 60 * 24 * 7

  def sign(user_id, opts \\ []) when is_binary(user_id) do
    ttl = Keyword.get(opts, :ttl, @default_ttl_seconds)
    now = System.system_time(:second)

    header = %{"alg" => "HS256", "typ" => "JWT"}
    payload = %{"sub" => user_id, "iat" => now, "exp" => now + ttl}

    signing_input = "#{encode_json(header)}.#{encode_json(payload)}"
    signature = hmac_sign(signing_input)

    "#{signing_input}.#{Base.url_encode64(signature, padding: false)}"
  end

  def verify(token) when is_binary(token) do
    case String.split(token, ".") do
      [header_b64, payload_b64, sig_b64] ->
        signing_input = "#{header_b64}.#{payload_b64}"
        expected_sig = hmac_sign(signing_input)

        with {:ok, actual_sig} <- Base.url_decode64(sig_b64, padding: false),
             true <- Plug.Crypto.secure_compare(actual_sig, expected_sig),
             {:ok, payload_json} <- Base.url_decode64(payload_b64, padding: false),
             {:ok, %{"sub" => user_id, "exp" => exp}} <- Jason.decode(payload_json),
             true <- exp > System.system_time(:second) do
          {:ok, user_id}
        else
          _ -> {:error, :invalid_token}
        end

      _ ->
        {:error, :invalid_token}
    end
  end

  def verify(_), do: {:error, :invalid_token}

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
