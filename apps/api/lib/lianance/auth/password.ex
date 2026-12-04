defmodule Lianance.Auth.Password do
  @moduledoc """
  PBKDF2-HMAC-SHA256 password hashing using Erlang OTP `:crypto`
  and constant-time comparison to prevent timing attacks.
  """

  @iterations 100_000
  @key_length 32
  @salt_bytes 16

  def hash(password) when is_binary(password) do
    salt = :crypto.strong_rand_bytes(@salt_bytes)
    derived = :crypto.pbkdf2_hmac(:sha256, password, salt, @iterations, @key_length)
    "pbkdf2_sha256$#{@iterations}$#{Base.url_encode64(salt, padding: false)}$#{Base.url_encode64(derived, padding: false)}"
  end

  def verify(password, stored_hash) when is_binary(password) and is_binary(stored_hash) do
    case String.split(stored_hash, "$") do
      ["pbkdf2_sha256", iter_str, salt_b64, expected_b64] ->
        with {iterations, ""} <- Integer.parse(iter_str),
             {:ok, salt} <- Base.url_decode64(salt_b64, padding: false),
             {:ok, expected} <- Base.url_decode64(expected_b64, padding: false) do
          derived = :crypto.pbkdf2_hmac(:sha256, password, salt, iterations, byte_size(expected))
          Plug.Crypto.secure_compare(derived, expected)
        else
          _ -> false
        end

      _ ->
        false
    end
  end

  def verify(_, _), do: false

  @doc """
  Runs a dummy PBKDF2 derivation to mitigate user enumeration timing attacks.
  """
  def dummy_verify do
    :crypto.pbkdf2_hmac(:sha256, "dummy_password", "0123456789abcdef", @iterations, @key_length)
    false
  end
end
