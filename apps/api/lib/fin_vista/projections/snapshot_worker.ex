defmodule FinVista.Projections.SnapshotWorker do
  @moduledoc """
  Scheduled GenServer that captures daily historical balance snapshots for all users (FV-016).
  Idempotent via PostgreSQL upsert on `(user_id, snapshot_date)`.
  """

  use GenServer
  require Logger

  @interval_ms 24 * 60 * 60 * 1000

  def start_link(opts \\ []) do
    GenServer.start_link(__MODULE__, opts, name: __MODULE__)
  end

  @impl true
  def init(_opts) do
    schedule_next()
    {:ok, %{}}
  end

  @impl true
  def handle_info(:capture_snapshots, state) do
    results = FinVista.Projections.capture_all_user_snapshots()
    Logger.info("FinVista SnapshotWorker captured #{length(results)} daily balance snapshots")
    schedule_next()
    {:noreply, state}
  end

  defp schedule_next do
    Process.send_after(self(), :capture_snapshots, @interval_ms)
  end
end
