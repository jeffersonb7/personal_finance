defmodule FinVista.Security.TokenBlacklist do
  @moduledoc """
  ETS-backed JWT revocation list keyed by `jti` with automatic expiration cleanup.
  Ensures logged-out tokens cannot be replayed before their `exp` timestamp.
  """

  use GenServer

  @table :finvista_revoked_tokens
  @cleanup_interval_ms 5 * 60 * 1000

  def start_link(_opts) do
    GenServer.start_link(__MODULE__, [], name: __MODULE__)
  end

  def revoke(jti, exp) when is_binary(jti) and is_integer(exp) do
    ensure_table()
    :ets.insert(@table, {jti, exp})
    :ok
  end

  def revoked?(jti) when is_binary(jti) do
    ensure_table()
    now = System.system_time(:second)

    case :ets.lookup(@table, jti) do
      [{^jti, exp}] when exp > now -> true
      [{^jti, _expired}] ->
        :ets.delete(@table, jti)
        false
      [] -> false
    end
  end

  def revoked?(_), do: false

  def reset do
    if :ets.whereis(@table) != :undefined do
      :ets.delete_all_objects(@table)
    end

    :ok
  end

  @impl true
  def init(_) do
    ensure_table()
    schedule_cleanup()
    {:ok, %{}}
  end

  @impl true
  def handle_info(:cleanup, state) do
    if :ets.whereis(@table) != :undefined do
      now = System.system_time(:second)
      :ets.select_delete(@table, [{{:"$1", :"$2"}, [{:"=<", :"$2", now}], [true]}])
    end

    schedule_cleanup()
    {:noreply, state}
  end

  defp ensure_table do
    if :ets.whereis(@table) == :undefined do
      :ets.new(@table, [:named_table, :public, :set, write_concurrency: true])
    end
  end

  defp schedule_cleanup do
    Process.send_after(self(), :cleanup, @cleanup_interval_ms)
  end
end
