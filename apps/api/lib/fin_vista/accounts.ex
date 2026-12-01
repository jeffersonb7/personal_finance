defmodule FinVista.Accounts do
  @moduledoc """
  Accounts & Authentication context (FV-003).
  Handles user registration, password hashing, authentication, and default category bootstrap.
  """

  import Ecto.Query
  alias Ecto.Multi
  alias FinVista.Repo
  alias FinVista.Accounts.User
  alias FinVista.Auth.Password
  alias FinVista.Finance.Category

  @default_categories [
    %{name: "Salário", type: "income", bucket: "income", color: "#2D6A54", icon: "Briefcase"},
    %{name: "Freela & Extras", type: "income", bucket: "income", color: "#3B6E8C", icon: "Sparkles"},
    %{name: "Moradia", type: "expense", bucket: "essential", monthly_budget_cents: 280_000, color: "#475569", icon: "Home"},
    %{name: "Alimentação", type: "expense", bucket: "essential", monthly_budget_cents: 160_000, color: "#A37B4E", icon: "Utensils"},
    %{name: "Transporte", type: "expense", bucket: "essential", monthly_budget_cents: 75_000, color: "#4E6E8A", icon: "Car"},
    %{name: "Saúde", type: "expense", bucket: "essential", monthly_budget_cents: 65_000, color: "#A6544E", icon: "HeartPulse"},
    %{name: "Lazer", type: "expense", bucket: "lifestyle", monthly_budget_cents: 90_000, color: "#8F6B7A", icon: "Film"},
    %{name: "Compras", type: "expense", bucket: "lifestyle", monthly_budget_cents: 100_000, color: "#9E7458", icon: "ShoppingBag"},
    %{name: "Aportes & Metas", type: "expense", bucket: "savings", monthly_budget_cents: 200_000, color: "#3A7268", icon: "PiggyBank"}
  ]

  def get_user(id) when is_binary(id), do: Repo.get(User, id)
  def get_user(_), do: nil

  def get_user_by_email(email) when is_binary(email) do
    Repo.one(from u in User, where: u.email == ^String.trim(email))
  end

  def register_user(attrs) when is_map(attrs) do
    changeset = registration_changeset(%User{}, attrs)

    Multi.new()
    |> Multi.insert(:user, changeset)
    |> Multi.run(:categories, fn repo, %{user: user} ->
      now = DateTime.utc_now() |> DateTime.truncate(:second)

      rows =
        Enum.map(@default_categories, fn cat ->
          Map.merge(cat, %{
            id: Ecto.UUID.generate(),
            user_id: user.id,
            monthly_budget_cents: Map.get(cat, :monthly_budget_cents, 0),
            inserted_at: now,
            updated_at: now
          })
        end)

      {count, _} = repo.insert_all(Category, rows)
      {:ok, count}
    end)
    |> Repo.transaction()
    |> case do
      {:ok, %{user: user}} -> {:ok, user}
      {:error, :user, changeset, _} -> {:error, changeset}
      {:error, _step, reason, _} -> {:error, reason}
    end
  end

  def authenticate_user(email, password) when is_binary(email) and is_binary(password) do
    case get_user_by_email(email) do
      %User{password_hash: hash} = user when is_binary(hash) ->
        if Password.verify(password, hash) do
          {:ok, user}
        else
          {:error, :invalid_credentials}
        end

      _ ->
        Password.dummy_verify()
        {:error, :invalid_credentials}
    end
  end

  def authenticate_user(_, _), do: {:error, :invalid_credentials}

  def registration_changeset(%User{} = user, attrs) do
    user
    |> User.changeset(attrs)
    |> Ecto.Changeset.cast(attrs, [:password])
    |> Ecto.Changeset.validate_required([:password])
    |> Ecto.Changeset.validate_length(:password, min: 8, max: 128)
    |> put_password_hash()
  end

  defp put_password_hash(%Ecto.Changeset{valid?: true} = changeset) do
    case Ecto.Changeset.get_change(changeset, :password) do
      nil -> changeset
      password -> Ecto.Changeset.put_change(changeset, :password_hash, Password.hash(password))
    end
  end

  defp put_password_hash(changeset), do: changeset
end
