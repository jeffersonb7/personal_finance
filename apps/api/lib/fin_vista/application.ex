defmodule FinVista.Application do
  @moduledoc false
  use Application

  @impl true
  def start(_type, _args) do
    children = [
      FinVista.Repo
    ]

    opts = [strategy: :one_for_one, name: FinVista.Supervisor]
    Supervisor.start_link(children, opts)
  end
end
