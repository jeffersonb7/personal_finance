defmodule Lianance.Finance do
  @moduledoc """
  Core Finance Context covering:
  - FV-004: Accounts, Net Worth & Liquidity
  - FV-005: Credit Cards, Closing/Due Days & 4-Month Future Invoice Projection
  - FV-006: Atomic Installment Purchases via Ecto.Multi
  - FV-007: Transactions CRUD with Atomic Balance Updates & Filtering
  All queries are strictly scoped by `user_id` for multi-tenant isolation.
  """

  import Ecto.Query
  alias Ecto.Multi
  alias Lianance.Repo
  alias Lianance.Finance.{
    Account,
    Billing,
    Category,
    CreditCard,
    CreditCardBillPayment,
    InstallmentGroup,
    Transaction
  }

  # ============================================================================
  # CATEGORIES (helper for user scoping)
  # ============================================================================

  def list_categories(user_id) do
    Repo.all(
      from c in Category,
        where: c.user_id == ^user_id,
        order_by: [asc: c.type, asc: c.name]
    )
  end

  def get_category(user_id, category_id) do
    if valid_uuid?(category_id) do
      Repo.one(from c in Category, where: c.user_id == ^user_id and c.id == ^category_id)
    end
  end

  # ============================================================================
  # ACCOUNTS (FV-004)
  # ============================================================================

  def list_accounts(user_id, opts \\ []) do
    include_archived = Keyword.get(opts, :include_archived, false)

    query =
      from a in Account,
        where: a.user_id == ^user_id,
        order_by: [asc: a.inserted_at]

    query =
      if include_archived,
        do: query,
        else: where(query, [a], is_nil(a.archived_at))

    Repo.all(query)
  end

  def get_account(user_id, account_id) do
    if valid_uuid?(account_id) do
      Repo.one(from a in Account, where: a.user_id == ^user_id and a.id == ^account_id)
    end
  end

  def create_account(user_id, attrs) do
    %Account{}
    |> Account.changeset(Map.put(stringify_keys(attrs), "user_id", user_id))
    |> Repo.insert()
  end

  def update_account(user_id, account_id, attrs) do
    case get_account(user_id, account_id) do
      nil ->
        {:error, :not_found}

      %Account{} = account ->
        account
        |> Account.changeset(Map.delete(stringify_keys(attrs), "user_id"))
        |> Repo.update()
    end
  end

  def archive_account(user_id, account_id) do
    update_account(user_id, account_id, %{
      "archived_at" => DateTime.utc_now() |> DateTime.truncate(:second)
    })
  end

  def accounts_summary(user_id) do
    accounts = list_accounts(user_id)

    assets_cents =
      accounts
      |> Enum.reject(&(&1.type == "debt"))
      |> Enum.reduce(0, &(&1.balance_cents + &2))

    debt_cents =
      accounts
      |> Enum.filter(&(&1.type == "debt"))
      |> Enum.reduce(0, &(abs(&1.balance_cents) + &2))

    liquid_balance_cents =
      accounts
      |> Enum.filter(&(&1.include_in_liquidity and &1.type != "debt"))
      |> Enum.reduce(0, &(&1.balance_cents + &2))

    %{
      assets_cents: assets_cents,
      debt_cents: debt_cents,
      net_worth_cents: assets_cents - debt_cents,
      liquid_balance_cents: liquid_balance_cents
    }
  end

  # ============================================================================
  # CREDIT CARDS & FUTURE INVOICES (FV-005)
  # ============================================================================

  def list_credit_cards(user_id, opts \\ []) do
    include_archived = Keyword.get(opts, :include_archived, false)
    ref_month = Keyword.get(opts, :reference_month, Billing.current_month_key())

    query =
      from c in CreditCard,
        where: c.user_id == ^user_id,
        order_by: [asc: c.inserted_at]

    query =
      if include_archived,
        do: query,
        else: where(query, [c], is_nil(c.archived_at))

    query
    |> Repo.all()
    |> Enum.map(&attach_card_summary(&1, ref_month))
  end

  def get_credit_card(user_id, card_id) do
    if valid_uuid?(card_id) do
      Repo.one(from c in CreditCard, where: c.user_id == ^user_id and c.id == ^card_id)
    end
  end

  def get_credit_card_with_summary(user_id, card_id, ref_month \\ Billing.current_month_key()) do
    case get_credit_card(user_id, card_id) do
      nil -> {:error, :not_found}
      card -> {:ok, attach_card_summary(card, ref_month)}
    end
  end

  def create_credit_card(user_id, attrs) do
    params = stringify_keys(attrs)

    with :ok <- verify_account_ownership(user_id, params["default_payment_account_id"]) do
      %CreditCard{}
      |> CreditCard.changeset(Map.put(params, "user_id", user_id))
      |> Repo.insert()
    end
  end

  def update_credit_card(user_id, card_id, attrs) do
    params = Map.delete(stringify_keys(attrs), "user_id")

    with %CreditCard{} = card <- get_credit_card(user_id, card_id),
         :ok <- verify_account_ownership(user_id, params["default_payment_account_id"]) do
      changeset = CreditCard.changeset(card, params)

      Multi.new()
      |> Multi.update(:credit_card, changeset)
      |> Multi.run(:recalculate_billing_months, fn repo, %{credit_card: updated_card} ->
        if updated_card.closing_day != card.closing_day or updated_card.due_day != card.due_day do
          recalculate_card_billing_months(repo, user_id, updated_card)
        else
          {:ok, 0}
        end
      end)
      |> Repo.transaction()
      |> case do
        {:ok, %{credit_card: updated_card}} -> {:ok, updated_card}
        {:error, :credit_card, cs, _} -> {:error, cs}
        {:error, _step, reason, _} -> {:error, reason}
      end
    else
      nil -> {:error, :not_found}
      error -> error
    end
  end

  def recalculate_card_billing_months(repo \\ Repo, user_id, %CreditCard{} = card) do
    txs =
      repo.all(
        from t in Transaction,
          where: t.user_id == ^user_id and t.credit_card_id == ^card.id
      )

    Enum.each(txs, fn tx ->
      first_month = Billing.compute_billing_month(tx.occurred_on, card.closing_day, card.due_day)
      offset = max(0, (tx.installment_number || 1) - 1)
      new_bm = Billing.add_months(first_month, offset)

      if tx.billing_month != new_bm do
        repo.update_all(
          from(t in Transaction, where: t.id == ^tx.id),
          set: [billing_month: new_bm]
        )
      end
    end)

    {:ok, length(txs)}
  end

  def archive_credit_card(user_id, card_id) do
    update_credit_card(user_id, card_id, %{
      "archived_at" => DateTime.utc_now() |> DateTime.truncate(:second)
    })
  end

  defp attach_card_summary(%CreditCard{} = card, ref_month) do
    raw_used_limit_cents =
      Repo.one(
        from t in Transaction,
          where:
            t.user_id == ^card.user_id and
              t.credit_card_id == ^card.id and
              t.type == "expense" and
              t.billing_month >= ^ref_month,
          select: coalesce(sum(t.amount_cents), 0)
      )
      |> to_int()

    paid_current_and_future_cents =
      Repo.one(
        from p in CreditCardBillPayment,
          where:
            p.user_id == ^card.user_id and
              p.credit_card_id == ^card.id and
              p.billing_month >= ^ref_month,
          select: coalesce(sum(p.amount_cents), 0)
      )
      |> to_int()

    used_limit_cents = max(0, raw_used_limit_cents - paid_current_and_future_cents)

    next_4 = Billing.next_months(ref_month, 4)

    bills_by_month =
      Repo.all(
        from t in Transaction,
          where:
            t.user_id == ^card.user_id and
              t.credit_card_id == ^card.id and
              t.type == "expense" and
              t.billing_month in ^next_4,
          group_by: t.billing_month,
          select: {t.billing_month, coalesce(sum(t.amount_cents), 0)}
      )
      |> Map.new(fn {m, sum} -> {m, to_int(sum)} end)

    payments_by_month =
      Repo.all(
        from p in CreditCardBillPayment,
          where:
            p.user_id == ^card.user_id and
              p.credit_card_id == ^card.id and
              p.billing_month in ^next_4,
          group_by: p.billing_month,
          select: {p.billing_month, coalesce(sum(p.amount_cents), 0)}
      )
      |> Map.new(fn {m, sum} -> {m, to_int(sum)} end)

    upcoming_bills =
      Enum.map(next_4, fn month ->
        amount_cents = Map.get(bills_by_month, month, 0)
        paid_cents = Map.get(payments_by_month, month, 0)
        remaining_cents = max(0, amount_cents - paid_cents)

        status =
          cond do
            amount_cents > 0 and paid_cents >= amount_cents -> "paid"
            paid_cents > 0 -> "partial"
            true -> "open"
          end

        %{
          month: month,
          amount_cents: amount_cents,
          paid_cents: paid_cents,
          remaining_cents: remaining_cents,
          status: status
        }
      end)

    current_bill_cents = Map.get(bills_by_month, ref_month, 0)
    current_bill_paid_cents = Map.get(payments_by_month, ref_month, 0)

    %{
      card: card,
      used_limit_cents: used_limit_cents,
      available_limit_cents: max(0, card.limit_cents - used_limit_cents),
      current_bill_cents: current_bill_cents,
      current_bill_paid_cents: current_bill_paid_cents,
      current_bill_remaining_cents: max(0, current_bill_cents - current_bill_paid_cents),
      upcoming_bills: upcoming_bills
    }
  end

  # ============================================================================
  # CREDIT CARD BILL PAYMENTS (Atomic Debit & Reversal)
  # ============================================================================

  def list_card_bill_payments(user_id, filters \\ %{}) do
    params = stringify_keys(filters)

    base =
      from p in CreditCardBillPayment,
        where: p.user_id == ^user_id,
        order_by: [desc: p.paid_on, desc: p.inserted_at]

    base =
      case params["credit_card_id"] do
        id when is_binary(id) and id != "" -> where(base, [p], p.credit_card_id == ^id)
        _ -> base
      end

    base =
      case params["billing_month"] do
        m when is_binary(m) and byte_size(m) == 7 -> where(base, [p], p.billing_month == ^m)
        _ -> base
      end

    Repo.all(base)
  end

  def get_card_bill_payment(user_id, payment_id) do
    if valid_uuid?(payment_id) do
      Repo.one(
        from p in CreditCardBillPayment,
          where: p.user_id == ^user_id and p.id == ^payment_id
      )
    end
  end

  def pay_credit_card_bill(user_id, card_id, attrs) do
    params = stringify_keys(attrs)
    account_id = params["account_id"]

    with %CreditCard{} = card <- get_credit_card(user_id, card_id),
         %Account{archived_at: nil} = account <- get_account(user_id, account_id) do
      if account.type == "debt" do
        {:error, {:validation, %{account_id: ["não é possível pagar fatura com uma conta de passivo"]}}}
      else
        payment_attrs =
          params
          |> Map.put("user_id", user_id)
          |> Map.put("credit_card_id", card.id)
          |> Map.put("account_id", account.id)
          |> Map.put_new("paid_on", Date.utc_today())

        changeset = CreditCardBillPayment.changeset(%CreditCardBillPayment{}, payment_attrs)

        if changeset.valid? do
          billing_month = Ecto.Changeset.get_field(changeset, :billing_month)
          amount_cents = Ecto.Changeset.get_field(changeset, :amount_cents)

          total_bill_cents =
            Repo.one(
              from t in Transaction,
                where:
                  t.user_id == ^user_id and
                    t.credit_card_id == ^card.id and
                    t.type == "expense" and
                    t.billing_month == ^billing_month,
                select: coalesce(sum(t.amount_cents), 0)
            )
            |> to_int()

          already_paid_cents =
            Repo.one(
              from p in CreditCardBillPayment,
                where:
                  p.user_id == ^user_id and
                    p.credit_card_id == ^card.id and
                    p.billing_month == ^billing_month,
                select: coalesce(sum(p.amount_cents), 0)
            )
            |> to_int()

          remaining_cents = max(0, total_bill_cents - already_paid_cents)

          cond do
            total_bill_cents == 0 ->
              {:error, {:validation, %{billing_month: ["não há lançamentos nesta fatura para pagar"]}}}

            remaining_cents == 0 ->
              {:error, {:validation, %{billing_month: ["esta fatura já está totalmente paga"]}}}

            amount_cents > remaining_cents ->
              {:error, {:validation, %{amount_cents: ["valor excede o saldo em aberto da fatura"]}}}

            true ->
              Multi.new()
              |> Multi.insert(:payment, changeset)
              |> Multi.run(:debit_account, fn repo, %{payment: payment} ->
                {count, _} =
                  repo.update_all(
                    from(a in Account,
                      where: a.id == ^payment.account_id and a.user_id == ^user_id
                    ),
                    inc: [balance_cents: -payment.amount_cents]
                  )

                if count == 1, do: {:ok, :debited}, else: {:error, :account_not_found}
              end)
              |> Multi.run(:clear_bill_transactions, fn repo, %{payment: payment} ->
                if already_paid_cents + payment.amount_cents >= total_bill_cents do
                  {updated, _} =
                    repo.update_all(
                      from(t in Transaction,
                        where:
                          t.user_id == ^user_id and
                            t.credit_card_id == ^card.id and
                            t.billing_month == ^billing_month and
                            t.status == "pending"
                      ),
                      set: [status: "cleared"]
                    )

                  {:ok, updated}
                else
                  {:ok, 0}
                end
              end)
              |> Repo.transaction()
              |> case do
                {:ok, %{payment: payment}} -> {:ok, payment}
                {:error, :payment, cs, _} -> {:error, cs}
                {:error, _step, reason, _} -> {:error, reason}
              end
          end
        else
          {:error, changeset}
        end
      end
    else
      _ -> {:error, :not_found}
    end
  end

  def update_card_bill_payment(user_id, payment_id, attrs) do
    params = stringify_keys(attrs)

    case get_card_bill_payment(user_id, payment_id) do
      nil ->
        {:error, :not_found}

      %CreditCardBillPayment{} = payment ->
        new_amount_cents = parse_int(params["amount_cents"])

        cond do
          is_nil(new_amount_cents) or new_amount_cents < 0 ->
            {:error,
             {:validation, %{amount_cents: ["deve ser maior ou igual a zero"]}}}

          new_amount_cents == 0 ->
            delete_card_bill_payment(user_id, payment_id)

          true ->
            update_attrs =
              %{
                "amount_cents" => new_amount_cents
              }
              |> maybe_put_param(params, "paid_on")
              |> maybe_put_param(params, "notes")

            changeset = CreditCardBillPayment.changeset(payment, update_attrs)

            if changeset.valid? do
              delta_cents = new_amount_cents - payment.amount_cents

              Multi.new()
              |> Multi.update(:payment, changeset)
              |> Multi.run(:adjust_account, fn repo, %{payment: updated_payment} ->
                if delta_cents == 0 do
                  {:ok, :unchanged}
                else
                  {count, _} =
                    repo.update_all(
                      from(a in Account,
                        where: a.id == ^updated_payment.account_id and a.user_id == ^user_id
                      ),
                      inc: [balance_cents: -delta_cents]
                    )

                  if count == 1, do: {:ok, :adjusted}, else: {:error, :account_not_found}
                end
              end)
              |> Multi.run(:clear_bill_transactions, fn repo, %{payment: updated_payment} ->
                total_bill_cents =
                  repo.one(
                    from t in Transaction,
                      where:
                        t.user_id == ^user_id and
                          t.credit_card_id == ^updated_payment.credit_card_id and
                          t.type == "expense" and
                          t.billing_month == ^updated_payment.billing_month,
                      select: coalesce(sum(t.amount_cents), 0)
                  )
                  |> to_int()

                total_paid_cents =
                  repo.one(
                    from p in CreditCardBillPayment,
                      where:
                        p.user_id == ^user_id and
                          p.credit_card_id == ^updated_payment.credit_card_id and
                          p.billing_month == ^updated_payment.billing_month,
                      select: coalesce(sum(p.amount_cents), 0)
                  )
                  |> to_int()

                if total_bill_cents > 0 and total_paid_cents >= total_bill_cents do
                  {updated, _} =
                    repo.update_all(
                      from(t in Transaction,
                        where:
                          t.user_id == ^user_id and
                            t.credit_card_id == ^updated_payment.credit_card_id and
                            t.billing_month == ^updated_payment.billing_month and
                            t.status == "pending"
                      ),
                      set: [status: "cleared"]
                    )

                  {:ok, updated}
                else
                  {:ok, 0}
                end
              end)
              |> Repo.transaction()
              |> case do
                {:ok, %{payment: updated_payment}} -> {:ok, updated_payment}
                {:error, :payment, cs, _} -> {:error, cs}
                {:error, _step, reason, _} -> {:error, reason}
              end
            else
              {:error, changeset}
            end
        end
    end
  end

  defp maybe_put_param(map, params, key) do
    if Map.has_key?(params, key), do: Map.put(map, key, params[key]), else: map
  end

  def delete_card_bill_payment(user_id, payment_id) do
    case get_card_bill_payment(user_id, payment_id) do
      nil ->
        {:error, :not_found}

      %CreditCardBillPayment{} = payment ->
        Multi.new()
        |> Multi.delete(:payment, payment)
        |> Multi.run(:refund_account, fn repo, _ ->
          {count, _} =
            repo.update_all(
              from(a in Account, where: a.id == ^payment.account_id and a.user_id == ^user_id),
              inc: [balance_cents: payment.amount_cents]
            )

          if count == 1, do: {:ok, :refunded}, else: {:error, :account_not_found}
        end)
        |> Repo.transaction()
        |> case do
          {:ok, _} -> {:ok, :deleted}
          {:error, _step, reason, _} -> {:error, reason}
        end
    end
  end

  # ============================================================================
  # INSTALLMENT PURCHASES (FV-006)
  # ============================================================================

  def create_installment_purchase(user_id, attrs) do
    params = stringify_keys(attrs)
    card_id = params["credit_card_id"]
    total_installments = parse_int(params["total_installments"])
    total_amount_cents = parse_int(params["amount_cents"] || params["total_amount_cents"])

    with %CreditCard{} = card <- get_credit_card(user_id, card_id),
         :ok <- verify_category_ownership(user_id, params["category_id"]),
         {:ok, purchase_date} <- parse_date(params["occurred_on"] || params["purchase_date"]),
         true <- is_integer(total_installments) and total_installments in 2..48,
         true <- is_integer(total_amount_cents) and total_amount_cents > 0 do
      first_billing_month =
        Billing.compute_billing_month(purchase_date, card.closing_day, card.due_day)

      amounts = Billing.split_installment_cents(total_amount_cents, total_installments)

      group_attrs = %{
        "user_id" => user_id,
        "credit_card_id" => card.id,
        "description" => params["description"],
        "total_amount_cents" => total_amount_cents,
        "total_installments" => total_installments,
        "purchase_date" => purchase_date
      }

      multi =
        Multi.new()
        |> Multi.insert(:installment_group, InstallmentGroup.changeset(%InstallmentGroup{}, group_attrs))
        |> Multi.run(:transactions, fn repo, %{installment_group: group} ->
          amounts
          |> Enum.with_index(1)
          |> Enum.reduce_while({:ok, []}, fn {part_cents, idx}, {:ok, acc} ->
            tx_attrs = %{
              "user_id" => user_id,
              "category_id" => params["category_id"],
              "credit_card_id" => card.id,
              "installment_group_id" => group.id,
              "installment_number" => idx,
              "description" => params["description"],
              "amount_cents" => part_cents,
              "type" => "expense",
              "status" => if(idx == 1, do: params["status"] || "cleared", else: "pending"),
              "occurred_on" => purchase_date,
              "billing_month" => Billing.add_months(first_billing_month, idx - 1),
              "notes" => params["notes"],
              "tags" => params["tags"] || []
            }

            case repo.insert(Transaction.changeset(%Transaction{}, tx_attrs)) do
              {:ok, tx} -> {:cont, {:ok, [tx | acc]}}
              {:error, changeset} -> {:halt, {:error, changeset}}
            end
          end)
          |> case do
            {:ok, list} -> {:ok, Enum.reverse(list)}
            error -> error
          end
        end)

      case Repo.transaction(multi) do
        {:ok, %{installment_group: group, transactions: txs}} ->
          {:ok, %{installment_group: group, transactions: txs}}

        {:error, _step, reason, _changes} ->
          {:error, reason}
      end
    else
      nil -> {:error, :not_found}
      _ -> {:error, :invalid_installment_params}
    end
  end

  # ============================================================================
  # TRANSACTIONS CRUD + ATOMIC BALANCE UPDATES (FV-007)
  # ============================================================================

  def list_transactions(user_id, filters \\ %{}) do
    params = stringify_keys(filters)

    base =
      from t in Transaction,
        where: t.user_id == ^user_id,
        order_by: [desc: t.occurred_on, desc: t.inserted_at],
        preload: [:installment_group]

    base
    |> maybe_filter_type(params["type"])
    |> maybe_filter_status(params["status"])
    |> maybe_filter_category(params["category_id"])
    |> maybe_filter_account(params["account_id"])
    |> maybe_filter_card(params["credit_card_id"])
    |> maybe_filter_month(params["month"])
    |> maybe_filter_date_range(params["from"], params["to"])
    |> maybe_filter_search(params["search"])
    |> Repo.all()
  end

  def get_transaction(user_id, tx_id) do
    if valid_uuid?(tx_id) do
      Repo.one(
        from t in Transaction,
          where: t.user_id == ^user_id and t.id == ^tx_id,
          preload: [:installment_group]
      )
    end
  end

  def create_transaction(user_id, attrs) do
    params = stringify_keys(attrs)
    installments = parse_int(params["total_installments"] || params["installments"])

    if params["credit_card_id"] && is_integer(installments) && installments >= 2 do
      create_installment_purchase(
        user_id,
        Map.put(params, "total_installments", installments)
      )
    else
      create_single_transaction(user_id, params)
    end
  end

  defp create_single_transaction(user_id, params) do
    with {:ok, enriched} <- enrich_credit_card_billing(user_id, params),
         :ok <- verify_category_ownership(user_id, enriched["category_id"]),
         :ok <- verify_account_ownership(user_id, enriched["account_id"]),
         :ok <- verify_account_ownership(user_id, enriched["to_account_id"]) do
      changeset = Transaction.changeset(%Transaction{}, Map.put(enriched, "user_id", user_id))

      Multi.new()
      |> Multi.insert(:transaction, changeset)
      |> Multi.run(:update_balances, fn repo, %{transaction: tx} ->
        apply_balance_effect(repo, tx, 1)
      end)
      |> Repo.transaction()
      |> case do
        {:ok, %{transaction: tx}} -> {:ok, Repo.preload(tx, :installment_group)}
        {:error, :transaction, changeset, _} -> {:error, changeset}
        {:error, _step, reason, _} -> {:error, reason}
      end
    end
  end

  def update_transaction(user_id, tx_id, attrs) do
    params = Map.delete(stringify_keys(attrs), "user_id")

    with %Transaction{} = old_tx <- get_transaction(user_id, tx_id),
         :ok <- verify_category_ownership(user_id, params["category_id"]),
         :ok <- verify_account_ownership(user_id, params["account_id"]),
         :ok <- verify_account_ownership(user_id, params["to_account_id"]),
         :ok <- verify_card_ownership(user_id, params["credit_card_id"]) do
      changeset = Transaction.changeset(old_tx, params)

      Multi.new()
      |> Multi.run(:revert_old_balance, fn repo, _ ->
        apply_balance_effect(repo, old_tx, -1)
      end)
      |> Multi.update(:transaction, changeset)
      |> Multi.run(:apply_new_balance, fn repo, %{transaction: new_tx} ->
        apply_balance_effect(repo, new_tx, 1)
      end)
      |> Repo.transaction()
      |> case do
        {:ok, %{transaction: tx}} -> {:ok, Repo.preload(tx, :installment_group)}
        {:error, :transaction, changeset, _} -> {:error, changeset}
        {:error, _step, reason, _} -> {:error, reason}
      end
    else
      nil -> {:error, :not_found}
      error -> error
    end
  end

  def delete_transaction(user_id, tx_id, opts \\ []) do
    delete_group = Keyword.get(opts, :delete_group, false)

    case get_transaction(user_id, tx_id) do
      nil ->
        {:error, :not_found}

      %Transaction{installment_group_id: group_id} when delete_group and is_binary(group_id) ->
        Multi.new()
        |> Multi.delete_all(
          :group,
          from(g in InstallmentGroup, where: g.user_id == ^user_id and g.id == ^group_id)
        )
        |> Repo.transaction()
        |> case do
          {:ok, _} -> {:ok, :deleted}
          {:error, _step, reason, _} -> {:error, reason}
        end

      %Transaction{} = tx ->
        Multi.new()
        |> Multi.run(:revert_balance, fn repo, _ ->
          apply_balance_effect(repo, tx, -1)
        end)
        |> Multi.delete(:transaction, tx)
        |> Repo.transaction()
        |> case do
          {:ok, _} -> {:ok, :deleted}
          {:error, _step, reason, _} -> {:error, reason}
        end
    end
  end

  # ============================================================================
  # PRIVATE HELPERS
  # ============================================================================

  # Only cleared non-credit-card transactions mutate account balance_cents
  defp apply_balance_effect(_repo, %Transaction{status: "pending"}, _direction), do: {:ok, :noop}
  defp apply_balance_effect(_repo, %Transaction{credit_card_id: id}, _direction) when is_binary(id), do: {:ok, :noop}
  defp apply_balance_effect(_repo, %Transaction{account_id: nil}, _direction), do: {:ok, :noop}

  defp apply_balance_effect(repo, %Transaction{} = tx, direction) do
    primary_delta =
      case tx.type do
        "income" -> tx.amount_cents * direction
        "expense" -> -tx.amount_cents * direction
        "transfer" -> -tx.amount_cents * direction
      end

    {count, _} =
      repo.update_all(
        from(a in Account, where: a.id == ^tx.account_id and a.user_id == ^tx.user_id),
        inc: [balance_cents: primary_delta]
      )

    if tx.type == "transfer" and is_binary(tx.to_account_id) do
      repo.update_all(
        from(a in Account, where: a.id == ^tx.to_account_id and a.user_id == ^tx.user_id),
        inc: [balance_cents: tx.amount_cents * direction]
      )
    end

    if count == 1, do: {:ok, :updated}, else: {:error, :account_not_found}
  end

  defp enrich_credit_card_billing(_user_id, %{"credit_card_id" => nil} = params), do: {:ok, params}
  defp enrich_credit_card_billing(_user_id, %{"credit_card_id" => ""} = params), do: {:ok, params}

  defp enrich_credit_card_billing(user_id, %{"credit_card_id" => card_id} = params)
       when is_binary(card_id) do
    case get_credit_card(user_id, card_id) do
      nil ->
        {:error, :not_found}

      %CreditCard{} = card ->
        if params["billing_month"] do
          {:ok, params}
        else
          case parse_date(params["occurred_on"]) do
            {:ok, date} ->
              bm = Billing.compute_billing_month(date, card.closing_day, card.due_day)
              {:ok, Map.put(params, "billing_month", bm)}

            _ ->
              {:ok, params}
          end
        end
    end
  end

  defp enrich_credit_card_billing(_user_id, params), do: {:ok, params}

  defp verify_account_ownership(_user_id, nil), do: :ok
  defp verify_account_ownership(_user_id, ""), do: :ok

  defp verify_account_ownership(user_id, account_id) do
    case get_account(user_id, account_id) do
      nil -> {:error, :not_found}
      _ -> :ok
    end
  end

  defp verify_category_ownership(_user_id, nil), do: :ok
  defp verify_category_ownership(_user_id, ""), do: :ok

  defp verify_category_ownership(user_id, category_id) do
    case get_category(user_id, category_id) do
      nil -> {:error, :not_found}
      _ -> :ok
    end
  end

  defp verify_card_ownership(_user_id, nil), do: :ok
  defp verify_card_ownership(_user_id, ""), do: :ok

  defp verify_card_ownership(user_id, card_id) do
    case get_credit_card(user_id, card_id) do
      nil -> {:error, :not_found}
      _ -> :ok
    end
  end

  defp valid_uuid?(id) when is_binary(id) and byte_size(id) == 36,
    do: match?({:ok, _}, Ecto.UUID.cast(id))

  defp valid_uuid?(_), do: false

  defp maybe_filter_type(q, type) when type in ~w(income expense transfer),
    do: where(q, [t], t.type == ^type)

  defp maybe_filter_type(q, _), do: q

  defp maybe_filter_status(q, status) when status in ~w(cleared pending),
    do: where(q, [t], t.status == ^status)

  defp maybe_filter_status(q, _), do: q

  defp maybe_filter_category(q, id) when is_binary(id) and id != "",
    do: where(q, [t], t.category_id == ^id)

  defp maybe_filter_category(q, _), do: q

  defp maybe_filter_account(q, id) when is_binary(id) and id != "",
    do: where(q, [t], t.account_id == ^id or t.to_account_id == ^id)

  defp maybe_filter_account(q, _), do: q

  defp maybe_filter_card(q, id) when is_binary(id) and id != "",
    do: where(q, [t], t.credit_card_id == ^id)

  defp maybe_filter_card(q, _), do: q

  defp maybe_filter_month(q, month) when is_binary(month) and byte_size(month) == 7 do
    case Date.from_iso8601("#{month}-01") do
      {:ok, start_date} ->
        end_date = Date.end_of_month(start_date)

        where(
          q,
          [t],
          t.billing_month == ^month or
            (is_nil(t.credit_card_id) and t.occurred_on >= ^start_date and t.occurred_on <= ^end_date)
        )

      _ ->
        q
    end
  end

  defp maybe_filter_month(q, _), do: q

  defp maybe_filter_date_range(q, from_str, to_str) do
    q =
      case parse_date(from_str) do
        {:ok, d} -> where(q, [t], t.occurred_on >= ^d)
        _ -> q
      end

    case parse_date(to_str) do
      {:ok, d} -> where(q, [t], t.occurred_on <= ^d)
      _ -> q
    end
  end

  defp maybe_filter_search(q, term) when is_binary(term) and term != "" do
    pattern = "%#{String.trim(term)}%"
    where(q, [t], ilike(t.description, ^pattern))
  end

  defp maybe_filter_search(q, _), do: q

  defp stringify_keys(map) when is_map(map) do
    Map.new(map, fn
      {k, v} when is_atom(k) -> {Atom.to_string(k), v}
      {k, v} -> {k, v}
    end)
  end

  defp to_int(%Decimal{} = d), do: Decimal.to_integer(d)
  defp to_int(n) when is_integer(n), do: n
  defp to_int(_), do: 0

  defp parse_int(v) when is_integer(v), do: v

  defp parse_int(v) when is_binary(v) do
    case Integer.parse(v) do
      {n, ""} -> n
      _ -> nil
    end
  end

  defp parse_int(_), do: nil

  defp parse_date(%Date{} = d), do: {:ok, d}
  defp parse_date(str) when is_binary(str), do: Date.from_iso8601(str)
  defp parse_date(_), do: {:error, :invalid_date}
end
