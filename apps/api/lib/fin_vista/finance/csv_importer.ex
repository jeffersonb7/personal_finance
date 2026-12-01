defmodule FinVista.Finance.CSVImporter do
  @moduledoc """
  Idempotent CSV transaction importer (FV-009).
  Generates deterministic `external_id` hashes per row and ignores duplicates
  via PostgreSQL partial unique index `transactions_user_external_id_uidx`.
  """

  import Ecto.Query
  alias FinVista.Repo
  alias FinVista.Finance
  alias FinVista.Finance.{Account, Transaction}

  def import_csv(user_id, account_id, csv_text)
      when is_binary(user_id) and is_binary(account_id) and is_binary(csv_text) do
    with %Account{} <- Finance.get_account(user_id, account_id) do
      categories = Finance.list_categories(user_id)
      default_inc = Enum.find(categories, &(&1.type == "income"))
      default_exp = Enum.find(categories, &(&1.type == "expense"))

      if is_nil(default_inc) or is_nil(default_exp) do
        {:error, :missing_categories}
      else
        lines =
          csv_text
          |> String.split(~r/\r?\n/, trim: true)
          |> Enum.drop(1)

        {parsed_rows, errors} =
          lines
          |> Enum.with_index(2)
          |> Enum.reduce({[], []}, fn {line, line_no}, {ok_acc, err_acc} ->
            case parse_line(line, user_id, account_id, default_inc.id, default_exp.id) do
              {:ok, row} -> {[row | ok_acc], err_acc}
              {:error, reason} -> {ok_acc, [%{line: line_no, reason: reason} | err_acc]}
            end
          end)

        parsed_rows = Enum.reverse(parsed_rows)
        errors = Enum.reverse(errors)

        now = DateTime.utc_now() |> DateTime.truncate(:second)

        entries =
          Enum.map(parsed_rows, fn r ->
            Map.merge(r, %{
              id: Ecto.UUID.generate(),
              inserted_at: now,
              updated_at: now
            })
          end)

        {inserted_count, inserted_rows} =
          if entries == [] do
            {0, []}
          else
            Repo.insert_all(Transaction, entries,
              on_conflict: :nothing,
              conflict_target: {:unsafe_fragment, "(user_id, external_id) WHERE external_id IS NOT NULL"},
              returning: [:amount_cents, :type]
            )
          end

        total_delta =
          Enum.reduce(inserted_rows, 0, fn row, acc ->
            if row.type == "income", do: acc + row.amount_cents, else: acc - row.amount_cents
          end)

        if total_delta != 0 do
          Repo.update_all(
            from(a in Account, where: a.id == ^account_id and a.user_id == ^user_id),
            inc: [balance_cents: total_delta]
          )
        end

        duplicates_skipped = length(entries) - inserted_count

        {:ok,
         %{
           imported: inserted_count,
           duplicates_skipped: duplicates_skipped,
           errors: errors
         }}
      end
    else
      nil -> {:error, :not_found}
    end
  end

  defp parse_line(line, user_id, account_id, inc_cat_id, exp_cat_id) do
    delimiter = if String.contains?(line, ";"), do: ";", else: ","

    cols =
      line
      |> String.split(delimiter)
      |> Enum.map(&(&1 |> String.trim() |> String.trim("\"")))

    case cols do
      [raw_date, raw_desc, raw_val | _] ->
        with {:ok, occurred_on} <- parse_date(raw_date),
             {:ok, signed_cents} when signed_cents != 0 <- parse_amount_cents(raw_val) do
          desc = if raw_desc == "", do: "Importado CSV", else: raw_desc
          type = if signed_cents > 0, do: "income", else: "expense"
          amount_cents = abs(signed_cents)
          category_id = if type == "income", do: inc_cat_id, else: exp_cat_id

          external_id =
            :crypto.hash(
              :sha256,
              "#{account_id}|#{Date.to_iso8601(occurred_on)}|#{signed_cents}|#{String.downcase(desc)}"
            )
            |> Base.encode16(case: :lower)

          {:ok,
           %{
             user_id: user_id,
             account_id: account_id,
             category_id: category_id,
             description: desc,
             amount_cents: amount_cents,
             type: type,
             status: "cleared",
             occurred_on: occurred_on,
             external_id: external_id,
             tags: ["csv"]
           }}
        else
          _ -> {:error, "Data ou valor inválido"}
        end

      _ ->
        {:error, "Colunas insuficientes (esperado: data;descrição;valor)"}
    end
  end

  defp parse_date(raw) do
    case Regex.run(~r/^(\d{2})\/(\d{2})\/(\d{4})$/, raw) do
      [_, d, m, y] -> Date.from_iso8601("#{y}-#{m}-#{d}")
      _ -> Date.from_iso8601(raw)
    end
  end

  defp parse_amount_cents(raw) do
    cleaned =
      raw
      |> String.replace("R$", "")
      |> String.replace(" ", "")

    normalized =
      if String.contains?(cleaned, ",") do
        cleaned |> String.replace(".", "") |> String.replace(",", ".")
      else
        cleaned
      end

    case Float.parse(normalized) do
      {val, ""} -> {:ok, round(val * 100)}
      _ -> {:error, :invalid_amount}
    end
  end
end
