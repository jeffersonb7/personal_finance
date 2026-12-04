alias Lianance.Repo
alias Lianance.Accounts.User
alias Lianance.Finance.{Account, CreditCard, Category, RecurringRule}
alias Lianance.Planning.FinancialGoal

user =
  case Repo.get_by(User, email: "demo@lianance.app") do
    nil ->
      %User{}
      |> User.changeset(%{
        email: "demo@lianance.app",
        name: "Usuário Demo",
        currency: "BRL",
        safety_threshold_cents: 500_000
      })
      |> Repo.insert!()

    existing ->
      existing
  end

# Contas padrão
itau =
  Repo.insert!(%Account{
    user_id: user.id,
    name: "Conta Principal",
    institution: "Itaú Personnalité",
    type: "checking",
    balance_cents: 685_040,
    include_in_liquidity: true,
    color: "#475569"
  })

Repo.insert!(%Account{
  user_id: user.id,
  name: "Reserva de Emergência (CDB 100% CDI)",
  institution: "Nubank Caixinha",
  type: "savings",
  balance_cents: 2_850_000,
  annual_yield_bps: 1125,
  include_in_liquidity: false,
  color: "#2D6A54"
})

# Cartão de Crédito padrão BR
Repo.insert!(%CreditCard{
  user_id: user.id,
  default_payment_account_id: itau.id,
  name: "Nubank Ultravioleta",
  institution: "Nubank",
  brand: "Mastercard",
  limit_cents: 1_400_000,
  closing_day: 24,
  due_day: 1,
  color: "#2B5F8A"
})

# Categorias 50/30/20
salary_cat =
  Repo.insert!(%Category{
    user_id: user.id,
    name: "Salário",
    type: "income",
    bucket: "income",
    color: "#2D6A54",
    icon: "Briefcase"
  })

housing_cat =
  Repo.insert!(%Category{
    user_id: user.id,
    name: "Moradia",
    type: "expense",
    bucket: "essential",
    monthly_budget_cents: 280_000,
    color: "#475569",
    icon: "Home"
  })

# Recorrências para motor de projeção
Repo.insert!(%RecurringRule{
  user_id: user.id,
  category_id: salary_cat.id,
  account_id: itau.id,
  description: "Salário Mensal",
  amount_cents: 1_150_000,
  type: "income",
  frequency: "monthly",
  day_of_month: 5,
  start_date: ~D[2025-01-01],
  is_fixed: true,
  active: true
})

Repo.insert!(%RecurringRule{
  user_id: user.id,
  category_id: housing_cat.id,
  account_id: itau.id,
  description: "Aluguel + Condomínio",
  amount_cents: 245_000,
  type: "expense",
  frequency: "monthly",
  day_of_month: 10,
  start_date: ~D[2025-01-01],
  is_fixed: true,
  active: true
})

# Meta inicial
Repo.insert!(%FinancialGoal{
  user_id: user.id,
  name: "Reserva de Emergência (6 meses)",
  target_amount_cents: 4_200_000,
  current_amount_cents: 2_850_000,
  monthly_contribution_cents: 135_000,
  deadline: ~D[2027-09-01],
  priority: "high",
  color: "#2D6A54"
})

IO.puts("Lianance seeds inseridos com sucesso para #{user.email}")
