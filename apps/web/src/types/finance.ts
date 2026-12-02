export type AccountType = 'checking' | 'savings' | 'investment' | 'cash' | 'debt' | 'benefit';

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
  closingDay: number; // 1-31
  dueDay: number; // 1-31
  color: string;
  defaultAccountId: string; // account that pays the bill
}

export type CardBillStatus = 'open' | 'closed' | 'overdue' | 'partial' | 'paid' | 'future';

export interface CardBillLifecycle {
  billingMonth: string;
  closingDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  total: number;
  paid: number;
  remaining: number;
  status: CardBillStatus;
}

export interface CreditCardBillPayment {
  id: string;
  creditCardId: string;
  accountId: string;
  billingMonth: string; // YYYY-MM
  amount: number;
  paidOn: string; // YYYY-MM-DD
  notes?: string;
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
  recurringRuleId?: string;
  notes?: string;
  tags?: string[];
}

export type RecurrenceFrequency = 'weekly' | 'biweekly' | 'monthly' | 'yearly';

export interface RecurringRuleAmountChange {
  id: string;
  recurringRuleId: string;
  amount: number;
  effectiveFrom: string; // YYYY-MM-DD
  note?: string;
}

export interface RecurringRule {
  id: string;
  description: string;
  amount: number;
  type: 'income' | 'expense';
  categoryId: string;
  accountId?: string;
  creditCardId?: string;
  frequency: RecurrenceFrequency;
  dayOfMonth: number; // 1-31
  startDate: string; // YYYY-MM-DD
  endDate?: string; // optional YYYY-MM-DD
  active: boolean;
  isFixed: boolean; // deterministic vs variable commitment
  amountChanges?: RecurringRuleAmountChange[];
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

export type PurchasePaymentMethod = 'account' | 'credit_card';

export interface PurchaseSimulationInput {
  description: string;
  amount: number;
  purchaseDate: string; // YYYY-MM-DD
  paymentMethod: PurchasePaymentMethod;
  accountId?: string;
  creditCardId?: string;
  installments: number;
  months: number;
}

export interface PurchaseInstallmentImpact {
  installmentNumber: number;
  totalInstallments: number;
  billingMonth: string; // YYYY-MM
  label: string; // MMM/YY
  amount: number;
  baselineInvoice: number;
  simulatedInvoice: number;
}

export interface PurchaseCreditCardImpact {
  creditCardId: string;
  creditCardName: string;
  closingDay: number;
  dueDay: number;
  limit: number;
  usedLimitBefore: number;
  usedLimitAfter: number;
  availableLimitBefore: number;
  availableLimitAfter: number;
  exceedsLimit: boolean;
  installments: PurchaseInstallmentImpact[];
}

export interface PurchaseProjectionPoint {
  month: string; // YYYY-MM
  label: string; // MMM/YY
  baselineBalance: number;
  simulatedBalance: number;
  delta: number;
  monthlyPurchaseImpact: number;
  baselineCardBill: number;
  simulatedCardBill: number;
  isNegative: boolean;
  isBelowSafetyThreshold: boolean;
}

export interface PurchaseSimulationResult {
  input: PurchaseSimulationInput;
  startingLiquidBalance: number;
  safetyThreshold: number;
  firstBillingMonth?: string;
  endingBaselineBalance: number;
  endingSimulatedBalance: number;
  finalDelta: number;
  minBaselineBalance: number;
  minBaselineMonth: string;
  minSimulatedBalance: number;
  minSimulatedMonth: string;
  goesNegative: boolean;
  belowSafetyThreshold: boolean;
  firstNegativeMonth?: string;
  firstBelowSafetyMonth?: string;
  status: 'safe' | 'warning' | 'danger';
  creditCardImpact: PurchaseCreditCardImpact | null;
  points: PurchaseProjectionPoint[];
}

export interface RecurringRuleUpdateInput {
  description?: string;
  amount?: number;
  type?: 'income' | 'expense';
  categoryId?: string;
  accountId?: string | null;
  creditCardId?: string | null;
  frequency?: RecurrenceFrequency;
  dayOfMonth?: number;
  active?: boolean;
}

export interface MaterializeRecurringOverride {
  description?: string;
  amount?: number;
  occurredOn?: string;
  categoryId?: string;
  accountId?: string | null;
  creditCardId?: string | null;
  billingMonth?: string | null;
  status?: Transaction['status'];
}

export interface FinanceState {
  accounts: Account[];
  creditCards: CreditCard[];
  cardBillPayments?: CreditCardBillPayment[];
  categories: Category[];
  transactions: Transaction[];
  recurringRules: RecurringRule[];
  goals: FinancialGoal[];
  safetyThreshold: number;
}
