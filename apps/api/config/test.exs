import Config

config :fin_vista, FinVista.Repo,
  username: "finvista",
  password: "finvista_dev_password",
  hostname: "localhost",
  port: 5432,
  database: "finvista_test#{System.get_env("MIX_TEST_PARTITION")}",
  pool: Ecto.Adapters.SQL.Sandbox,
  pool_size: System.schedulers_online() * 2
