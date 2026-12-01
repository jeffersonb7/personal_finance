defmodule FinVista.Application do
  @moduledoc false
  use Application

  @impl true
  def start(_type, _args) do
    children =
      [
        FinVista.Repo,
        FinVista.Security.RateLimiter,
        FinVista.Security.TokenBlacklist
      ] ++
        if Application.get_env(:fin_vista, :start_server, true) do
          port = Application.get_env(:fin_vista, :http_port, 4000)

          [
            FinVista.Projections.SnapshotWorker,
            {Bandit, plug: FinVistaWeb.Router, port: port}
          ]
        else
          []
        end

    opts = [strategy: :one_for_one, name: FinVista.Supervisor]
    Supervisor.start_link(children, opts)
  end
end
