defmodule Lianance.Application do
  @moduledoc false
  use Application

  @impl true
  def start(_type, _args) do
    children =
      [
        Lianance.Repo,
        Lianance.Security.RateLimiter,
        Lianance.Security.TokenBlacklist
      ] ++
        if Application.get_env(:lianance, :start_server, true) do
          port = Application.get_env(:lianance, :http_port, 4000)

          [
            Lianance.Projections.SnapshotWorker,
            {Bandit, plug: LiananceWeb.Router, port: port}
          ]
        else
          []
        end

    opts = [strategy: :one_for_one, name: Lianance.Supervisor]
    Supervisor.start_link(children, opts)
  end
end
