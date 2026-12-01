defmodule FinVista.Crypto.Vault do
  @moduledoc """
  Application-level authenticated encryption at rest using AES-256-GCM (OTP `:crypto`).
  Format: `enc:v1:<iv_b64>:<tag_b64>:<ciphertext_b64>`
  Uses a unique random 96-bit (12-byte) IV per encryption and 128-bit GCM auth tag.
  """

  @aad "FinVista.AES256GCM.v1"
  @iv_bytes 12
  @tag_bytes 16
  @prefix "enc:v1:"

  def encrypt(nil), do: nil

  def encrypt(plaintext) when is_binary(plaintext) do
    iv = :crypto.strong_rand_bytes(@iv_bytes)
    key = encryption_key()

    {ciphertext, tag} =
      :crypto.crypto_one_time_aead(:aes_256_gcm, key, iv, plaintext, @aad, @tag_bytes, true)

    @prefix <>
      Base.url_encode64(iv, padding: false) <>
      ":" <>
      Base.url_encode64(tag, padding: false) <>
      ":" <>
      Base.url_encode64(ciphertext, padding: false)
  end

  def decrypt(nil), do: {:ok, nil}

  def decrypt(@prefix <> rest) do
    case String.split(rest, ":") do
      [iv_b64, tag_b64, ct_b64] ->
        with {:ok, iv} <- Base.url_decode64(iv_b64, padding: false),
             {:ok, tag} <- Base.url_decode64(tag_b64, padding: false),
             {:ok, ct} <- Base.url_decode64(ct_b64, padding: false),
             plain when is_binary(plain) <-
               :crypto.crypto_one_time_aead(:aes_256_gcm, encryption_key(), iv, ct, @aad, tag, false) do
          {:ok, plain}
        else
          _ -> {:error, :decryption_failed}
        end

      _ ->
        {:error, :invalid_ciphertext}
    end
  end

  # Backwards compatibility for legacy unencrypted rows
  def decrypt(plaintext) when is_binary(plaintext), do: {:ok, plaintext}

  def encrypted?(value) when is_binary(value), do: String.starts_with?(value, @prefix)
  def encrypted?(_), do: false

  defp encryption_key do
    raw =
      Application.get_env(
        :fin_vista,
        :encryption_key,
        "finvista_dev_aes256_key_32bytes!"
      )

    # Always derive a strict 32-byte (256-bit) key via SHA-256 if not already 32 bytes
    if byte_size(raw) == 32 do
      raw
    else
      :crypto.hash(:sha256, raw)
    end
  end
end
