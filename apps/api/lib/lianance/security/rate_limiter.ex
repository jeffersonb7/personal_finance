defmodule Lianance.Security.RateLimiter do
  @moduledoc """
  ETS-backed fixed-window rate limiter to protect auth and API endpoints against brute-force / DoS.
  """

  use GenServer

  @table :lianance_rate_limiter
  @cleanup_interval_ms 60_000

  def start_link(_opts) do
    GenServer.start_link(__MODULE__, [], name: __MODULE__)
  end

  @doc """
  Checks and increments the request counter for `{bucket, key}` within `window_seconds`.
  Returns `:ok` or `{:error, retry_after_seconds}`.
  """
  def check_rate(bucket, key, limit, window_seconds \\ 60) do
    ensure_table()
    now = System.system_time(:second)
    window_id = div(now, window_seconds)
    ets_key = {bucket, key, window_id}

    count = :ets.update_counter(@table, ets_key, {2, 1}, {ets_key, 0})

    if count <= limit do
      :ok
    else
      retry_after = max(1, (window_id + 1) * window_seconds - now)
      {:error, retry_after}
    end
  end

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
    # Periodically clear stale buckets to bound memory
    if :ets.whereis(@table) != :undefined do
      :ets.delete_all_objects(@table)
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
