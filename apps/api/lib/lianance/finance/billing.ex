defmodule Lianance.Finance.Billing do
  @moduledoc """
  Pure Brazilian credit card billing cycle and exact-cent installment math.
  """

  @doc """
  Computes the billing month (`"YYYY-MM"`) for a purchase on `purchase_date`
  given the card's `closing_day` and `due_day` (1..31).
  On shorter months, `closing_day` is clamped to the last valid day of the month.
  """
  def compute_billing_month(
        %Date{year: year, month: month, day: day} = purchase_date,
        closing_day,
        due_day
      ) do
    effective_closing_day = min(closing_day, Date.days_in_month(purchase_date))

    offset =
      0
      |> then(fn acc -> if day >= effective_closing_day, do: acc + 1, else: acc end)
      |> then(fn acc -> if due_day < closing_day, do: acc + 1, else: acc end)

    add_months(format_month(year, month), offset)
  end

  def format_month(year, month) do
    "#{year}-#{String.pad_leading(Integer.to_string(month), 2, "0")}"
  end

  def current_month_key(reference_date \\ Date.utc_today()) do
    format_month(reference_date.year, reference_date.month)
  end

  @doc """
  Adds `delta` months to a `"YYYY-MM"` string.
  """
  def add_months(month_key, delta) when is_binary(month_key) and is_integer(delta) do
    [y_str, m_str] = String.split(month_key, "-")
    total = String.to_integer(y_str) * 12 + (String.to_integer(m_str) - 1) + delta
    new_year = div(total, 12)
    new_month = rem(total, 12) + 1
    format_month(new_year, new_month)
  end

  @doc """
  Returns the next `count` billing months starting from `start_month_key`.
  """
  def next_months(start_month_key, count) when count >= 1 do
    Enum.map(0..(count - 1), &add_months(start_month_key, &1))
  end

  @doc """
  Splits `total_cents` across `installments` without losing a single cent.
  Any remainder cents are added to the first installment (Brazilian standard).

  ## Example
      iex> Lianance.Finance.Billing.split_installment_cents(100_000, 3)
      [33334, 33333, 33333]
  """
  def split_installment_cents(total_cents, installments)
      when is_integer(total_cents) and total_cents > 0 and is_integer(installments) and
             installments >= 1 do
    base = div(total_cents, installments)
    remainder = rem(total_cents, installments)

    for i <- 1..installments do
      if i == 1, do: base + remainder, else: base
    end
  end
end
