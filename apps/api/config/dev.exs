import Config

config :lianance, Lianance.Repo,
  username: "lianance",
  password: "lianance_dev_password",
  hostname: "localhost",
  port: String.to_integer(System.get_env("PGPORT") || "5433"),
  database: "lianance_dev",
  stacktrace: true,
  show_sensitive_data_on_connection_error: true,
  pool_size: 10
