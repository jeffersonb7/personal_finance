defmodule FinVista.Schema do
  @moduledoc """
  Base schema macro configuring binary_id primary/foreign keys and UTC timestamps.
  """
  defmacro __using__(_) do
    quote do
      use Ecto.Schema
      import Ecto.Changeset

      @primary_key {:id, :binary_id, autogenerate: true}
      @foreign_key_type :binary_id
      @timestamps_opts [type: :utc_datetime]
    end
  end
end
