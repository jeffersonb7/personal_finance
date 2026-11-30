defmodule FinVista.Finance.Category do
  use FinVista.Schema

  @types ~w(income expense)
  @buckets ~w(essential lifestyle savings income)

  schema "categories" do
    field :name, :string
    field :type, :string
    field :bucket, :string
    field :monthly_budget_cents, :integer, default: 0
    field :color, :string, default: "#475569"
    field :icon, :string, default: "Tag"

    belongs_to :user, FinVista.Accounts.User
    belongs_to :parent, __MODULE__
    has_many :subcategories, __MODULE__, foreign_key: :parent_id

    timestamps()
  end

  def changeset(category, attrs) do
    category
    |> cast(attrs, [
      :user_id,
      :parent_id,
      :name,
      :type,
      :bucket,
      :monthly_budget_cents,
      :color,
      :icon
    ])
    |> validate_required([:user_id, :name, :type, :bucket])
    |> validate_inclusion(:type, @types)
    |> validate_inclusion(:bucket, @buckets)
    |> validate_number(:monthly_budget_cents, greater_than_or_equal_to: 0)
    |> unique_constraint([:user_id, :type, :name])
    |> foreign_key_constraint(:user_id)
  end
end
