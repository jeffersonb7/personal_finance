import Config

config :lianance,
  ecto_repos: [Lianance.Repo],
  generators: [binary_id: true, timestamp_type: :utc_datetime]

config :lianance, Lianance.Repo,
  migration_primary_key: [type: :binary_id],
  migration_foreign_key: [type: :binary_id],
  migration_timestamps: [type: :utc_datetime]

import_config "#{config_env()}.exs"
