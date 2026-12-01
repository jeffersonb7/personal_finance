defmodule FinVista.Ecto.EncryptedText do
  @moduledoc """
  Transparent Ecto custom type backed by AES-256-GCM (`FinVista.Crypto.Vault`).
  Encrypts values before persisting to PostgreSQL and decrypts on read.
  """

  use Ecto.Type
  alias FinVista.Crypto.Vault

  @impl true
  def type, do: :string

  @impl true
  def cast(nil), do: {:ok, nil}
  def cast(val) when is_binary(val), do: {:ok, val}
  def cast(_), do: :error

  @impl true
  def dump(nil), do: {:ok, nil}
  def dump(val) when is_binary(val), do: {:ok, Vault.encrypt(val)}
  def dump(_), do: :error

  @impl true
  def load(nil), do: {:ok, nil}

  def load(val) when is_binary(val) do
    case Vault.decrypt(val) do
      {:ok, plain} -> {:ok, plain}
      {:error, _} -> :error
    end
  end
end
