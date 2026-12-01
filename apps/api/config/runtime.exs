import Config

if config_env() == :prod do
  database_url =
    System.get_env("DATABASE_URL") ||
      raise """
      environment variable DATABASE_URL is missing.
      For example: ecto://USER:PASS@HOST/DATABASE
      """

  jwt_secret =
    System.get_env("JWT_SECRET") ||
      raise "environment variable JWT_SECRET is missing (minimum 32 bytes)."

  encryption_key =
    System.get_env("ENCRYPTION_KEY") ||
      raise "environment variable ENCRYPTION_KEY is missing (32-byte key for AES-256-GCM)."

  cors_origins =
    (System.get_env("CORS_ORIGINS") || "")
    |> String.split(",", trim: true)
    |> Enum.map(&String.trim/1)

  config :fin_vista,
    jwt_secret: jwt_secret,
    encryption_key: encryption_key,
    cors_origins: cors_origins,
    secure_cookies: true,
    enable_hsts: true,
    http_port: String.to_integer(System.get_env("PORT") || "4000")

  config :fin_vista, FinVista.Repo,
    url: database_url,
    pool_size: String.to_integer(System.get_env("POOL_SIZE") || "10")
end
