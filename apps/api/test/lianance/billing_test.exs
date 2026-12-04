defmodule Lianance.BillingAndAuthUnitTest do
  use ExUnit.Case, async: true

  alias Lianance.Auth.{Password, Token}
  alias Lianance.Finance.Billing

  describe "FV-005 Brazilian credit card billing month" do
    test "closing day 24 / due day 1 shifts to next calendar month" do
      assert Billing.compute_billing_month(~D[2026-05-10], 24, 1) == "2026-06"
      assert Billing.compute_billing_month(~D[2026-05-24], 24, 1) == "2026-07"
    end

    test "closing day 12 / due day 20 stays in same month before closing" do
      assert Billing.compute_billing_month(~D[2026-05-10], 12, 20) == "2026-05"
      assert Billing.compute_billing_month(~D[2026-05-12], 12, 20) == "2026-06"
    end
  end

  describe "FV-006 exact-cent installment split" do
    test "adds remainder cents to first installment so total is exact" do
      parts = Billing.split_installment_cents(100_000, 3)
      assert parts == [33_334, 33_333, 33_333]
      assert Enum.sum(parts) == 100_000
    end
  end

  describe "FV-003 password hashing and HS256 JWT" do
    test "hashes and verifies passwords safely" do
      hash = Password.hash("MinhaSenhaForte123")
      assert String.starts_with?(hash, "pbkdf2_sha256$")
      assert Password.verify("MinhaSenhaForte123", hash)
      refute Password.verify("SenhaErrada", hash)
    end

    test "signs and verifies JWT and rejects tampered or expired tokens" do
      user_id = Ecto.UUID.generate()
      token = Token.sign(user_id)
      assert {:ok, ^user_id} = Token.verify(token)
      assert {:error, :invalid_token} = Token.verify(token <> "tampered")

      expired = Token.sign(user_id, ttl: -10)
      assert {:error, :invalid_token} = Token.verify(expired)
    end
  end
end
