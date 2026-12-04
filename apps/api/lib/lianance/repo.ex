defmodule Lianance.Repo do
  use Ecto.Repo,
    otp_app: :lianance,
    adapter: Ecto.Adapters.Postgres
end
