import Config

config :fin_vista,
  ecto_repos: [FinVista.Repo],
  generators: [binary_id: true, timestamp_type: :utc_datetime]

config :fin_vista, FinVista.Repo,
  migration_primary_key: [type: :binary_id],
  migration_foreign_key: [type: :binary_id],
  migration_timestamps: [type: :utc_datetime]

import_config "#{config_env()}.exs"
