export type AccountType = 'checking' | 'savings' | 'investment' | 'cash' | 'debt';

export interface Account {
  id: string;
  name: string;
  institution: string;
  type: AccountType;
  balance: number; // positive for assets, negative or positive debt handled by type
  color: string;
  annualYieldRate?: number; // % a.a. for savings/investments
  includeInLiquidity: boolean; // counts toward liquid cash runway / safe-to-spend
}

export interface CreditCard {
  id: string;
  name: string;
  institution: string;
  brand: 'Visa' | 'Mastercard' | 'Elo' | 'Amex';
  limit: number;
  closingDay: number; // 1-28
  dueDay: number; // 1-28
  color: string;
  defaultAccountId: string; // account that pays the bill
}

export type CategoryBucket = 'essential' | 'lifestyle' | 'savings' | 'income';

export interface Category {
  id: string;
  name: string;
  type: 'income' | 'expense';
  bucket: CategoryBucket; // Supports 50/30/20 rule
  color: string;
  icon: string;
  monthlyBudget?: number;
}

export type TransactionType = 'income' | 'expense' | 'transfer';
export type TransactionStatus = 'cleared' | 'pending';

export interface Transaction {
  id: string;
  description: string;
  amount: number; // always positive
  type: TransactionType;
  date: string; // YYYY-MM-DD (cash date or purchase date)
  categoryId: string;
  accountId?: string; // bank/cash account
  toAccountId?: string; // for transfers
  creditCardId?: string; // if charged to a credit card
  billingMonth?: string; // YYYY-MM for credit card invoice attribution
  status: TransactionStatus;
  installmentGroupId?: string;
  installmentNumber?: number;
  totalInstallments?: number;
  notes?: string;
  tags?: string[];
}

export type RecurrenceFrequency = 'weekly' | 'biweekly' | 'monthly' | 'yearly';

export interface RecurringRule {
  id: string;
  description: string;
  amount: number;
  type: 'income' | 'expense';
  categoryId: string;
  accountId?: string;
  creditCardId?: string;
  frequency: RecurrenceFrequency;
  dayOfMonth: number; // 1-28
  startDate: string; // YYYY-MM-DD
  endDate?: string; // optional YYYY-MM-DD
  active: boolean;
  isFixed: boolean; // deterministic vs variable commitment
}

export interface FinancialGoal {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  deadline: string; // YYYY-MM-DD
  monthlyContribution: number;
  color: string;
  priority: 'high' | 'medium' | 'low';
}

export interface ScenarioConfig {
  id: string;
  name: string;
  incomeDeltaPercent: number; // e.g., +10 or -20
  variableExpenseCutPercent: number; // e.g., 15 means 15% reduction in variable expenses
  extraMonthlyInvestment: number; // extra R$ invested/saved per month
  annualInvestmentReturn: number; // % a.a. (e.g., 10.5%)
  annualInflationRate: number; // % a.a. (e.g., 4.5%)
  oneTimeEventAmount: number; // positive = windfall, negative = big purchase
  oneTimeEventMonthOffset: number; // months from now (0..60)
  oneTimeEventLabel: string;
  incomePauseMonths: number; // stress test: 0..12 months without salary
  safetyThreshold: number; // minimum liquid buffer alert
}

export interface DailyProjectionEvent {
  description: string;
  amount: number; // signed (+ inflow, - outflow)
  source: 'pending' | 'recurring' | 'card_bill' | 'variable_avg' | 'scenario';
  categoryId?: string;
}

export interface DailyProjectionPoint {
  date: string; // YYYY-MM-DD
  label: string; // DD/MM
  inflow: number;
  outflow: number;
  baselineBalance: number;
  scenarioBalance: number;
  events: DailyProjectionEvent[];
}

export interface MonthlyProjectionPoint {
  month: string; // YYYY-MM
  label: string; // MMM/YY
  baselineCash: number;
  baselineInvestments: number;
  baselineNetWorth: number;
  scenarioCash: number;
  scenarioInvestments: number;
  scenarioNetWorth: number;
  projectedIncome: number;
  projectedExpenses: number;
  cardBillTotal: number;
}

export interface FinanceState {
  accounts: Account[];
  creditCards: CreditCard[];
  categories: Category[];
  transactions: Transaction[];
  recurringRules: RecurringRule[];
  goals: FinancialGoal[];
  safetyThreshold: number;
}
