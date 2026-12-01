import Config

config :fin_vista, FinVista.Repo,
  username: "finvista",
  password: "finvista_dev_password",
  hostname: "localhost",
  port: String.to_integer(System.get_env("PGPORT") || "5433"),
  database: "finvista_dev",
  stacktrace: true,
  show_sensitive_data_on_connection_error: true,
  pool_size: 10
