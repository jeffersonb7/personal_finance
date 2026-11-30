import Config

config :fin_vista, FinVista.Repo,
  username: "finvista",
  password: "finvista_dev_password",
  hostname: "localhost",
  port: 5432,
  database: "finvista_dev",
  stacktrace: true,
  show_sensitive_data_on_connection_error: true,
  pool_size: 10
