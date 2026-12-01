import Config

config :logger, level: :warning

config :fin_vista,
  start_server: false,
  rate_limit_enabled: false,
  jwt_secret: "finvista_test_secret_key_for_exunit_suite",
  encryption_key: "finvista_test_aes256_key_32bytes"

config :logger, level: :warning

config :fin_vista, FinVista.Repo,
  username: "finvista",
  password: "finvista_dev_password",
  hostname: "localhost",
  port: String.to_integer(System.get_env("PGPORT") || "5433"),
  database: "finvista_test#{System.get_env("MIX_TEST_PARTITION")}",
  pool: Ecto.Adapters.SQL.Sandbox,
  pool_size: System.schedulers_online() * 2
