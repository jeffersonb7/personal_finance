defmodule FinVista.Repo do
  use Ecto.Repo,
    otp_app: :fin_vista,
    adapter: Ecto.Adapters.Postgres
end
