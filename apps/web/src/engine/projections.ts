import {
  CardBillLifecycle,
  CardBillStatus,
  CreditCard,
  CreditCardBillPayment,
  DailyProjectionEvent,
  DailyProjectionPoint,
  FinanceState,
  MonthlyProjectionPoint,
  PurchaseCreditCardImpact,
  PurchaseInstallmentImpact,
  PurchaseProjectionPoint,
  PurchaseSimulationInput,
  PurchaseSimulationResult,
  RecurringRule,
  ScenarioConfig,
  Transaction,
} from '../types/finance';
import {
  addMonthsToKey,
  computeBillingMonth,
  formatMonthLabel,
  formatShortDateBR,
  getMonthKey,
  parseISODate,
  toISODate,
} from './formatters';

export const DEFAULT_SCENARIO: ScenarioConfig = {
  id: 'default',
  name: 'Cenário Simulado',
  incomeDeltaPercent: 0,
  variableExpenseCutPercent: 0,
  extraMonthlyInvestment: 0,
  annualInvestmentReturn: 11.25,
  annualInflationRate: 4.5,
  oneTimeEventAmount: 0,
  oneTimeEventMonthOffset: 2,
  oneTimeEventLabel: 'Evento extraordinário',
  incomePauseMonths: 0,
  safetyThreshold: 5000,
};

export interface FinancialSummary {
  liquidBalance: number;
  investedBalance: number;
  debtBalance: number;
  netWorth: number;
  monthIncome: number;
  monthExpenses: number;
  monthCashFlow: number;
  savingsRate: number;
  upcomingBills30d: number;
  safeToSpend: number;
  runwayDays: number;
  averageDailyVariableExpense: number;
}

/**
 * Computes total credit card invoice for a given card and billing month (YYYY-MM).
 */
export function getCardBillForMonth(
  transactions: Transaction[],
  cardId: string,
  monthKey: string
): number {
  return transactions
    .filter((t) => t.creditCardId === cardId && t.type === 'expense' && t.billingMonth === monthKey)
    .reduce((sum, t) => sum + t.amount, 0);
}

/**
 * Computes total amount already paid for a credit card bill in a given billing month (YYYY-MM).
 */
export function getCardBillPaidForMonth(
  payments: CreditCardBillPayment[] | undefined,
  cardId: string,
  monthKey: string
): number {
  if (!payments || payments.length === 0) return 0;
  return Math.round(
    payments
      .filter((p) => p.creditCardId === cardId && p.billingMonth === monthKey)
      .reduce((sum, p) => sum + p.amount, 0) * 100
  ) / 100;
}

/**
 * Computes remaining unpaid amount for a credit card bill in a given billing month (YYYY-MM).
 */
export function getCardBillRemainingForMonth(
  transactions: Transaction[],
  payments: CreditCardBillPayment[] | undefined,
  cardId: string,
  monthKey: string
): number {
  const total = getCardBillForMonth(transactions, cardId, monthKey);
  const paid = getCardBillPaidForMonth(payments, cardId, monthKey);
  return Math.max(0, Math.round((total - paid) * 100) / 100);
}

/**
 * Returns the continuous list of billing months (YYYY-MM) for a credit card,
 * starting at `referenceMonthKey` through the furthest month that has
 * expenses or bill payments (always including at least `referenceMonthKey`).
 */
export function getCardBillMonths(
  transactions: Transaction[],
  payments: CreditCardBillPayment[] | undefined,
  cardId: string,
  referenceMonthKey: string
): string[] {
  let lastMonth = referenceMonthKey;

  for (const t of transactions) {
    if (
      t.creditCardId !== cardId ||
      t.type !== 'expense' ||
      t.amount <= 0 ||
      !t.billingMonth
    ) {
      continue;
    }
    if (t.billingMonth > lastMonth) {
      lastMonth = t.billingMonth;
    }
  }

  for (const p of payments || []) {
    if (p.creditCardId !== cardId || p.amount <= 0 || !p.billingMonth) continue;
    if (p.billingMonth > lastMonth) {
      lastMonth = p.billingMonth;
    }
  }

  const months: string[] = [];
  let cursor = referenceMonthKey;
  for (let i = 0; i < 120; i++) {
    months.push(cursor);
    if (cursor >= lastMonth) break;
    cursor = addMonthsToKey(cursor, 1);
  }
  return months;
}

/**
 * Derives payment status ('paid' | 'partial' | 'open') for a credit card bill.
 */
export function getCardBillStatus(totalBill: number, paidAmount: number): CardBillStatus {
  if (totalBill > 0 && paidAmount >= totalBill - 0.005) return 'paid';
  if (paidAmount > 0) return 'partial';
  return 'open';
}

function clampDayToMonth(monthKey: string, day: number): string {
  const [yStr, mStr] = monthKey.split('-');
  const year = parseInt(yStr, 10);
  const month = parseInt(mStr, 10);
  const lastDay = new Date(year, month, 0).getDate();
  const clamped = Math.min(Math.max(1, day), lastDay);
  return `${monthKey}-${String(clamped).padStart(2, '0')}`;
}

/**
 * Computes the exact closingDate and dueDate (YYYY-MM-DD) for a credit card billingMonth (YYYY-MM).
 * If dueDay < closingDay (e.g., closes day 24, due day 1), the bill closes in the previous month.
 */
export function getCardBillCycleDates(
  card: Pick<CreditCard, 'closingDay' | 'dueDay'>,
  billingMonth: string
): { closingDate: string; dueDate: string } {
  const dueDate = clampDayToMonth(billingMonth, card.dueDay);
  const closingMonth =
    card.dueDay < card.closingDay ? addMonthsToKey(billingMonth, -1) : billingMonth;
  const closingDate = clampDayToMonth(closingMonth, card.closingDay);
  return { closingDate, dueDate };
}

/**
 * Computes the full lifecycle of a credit card bill for a billingMonth:
 * - paid: fully settled
 * - partial: partially paid
 * - overdue: unpaid and past dueDate
 * - closed: unpaid, on/after closingDate and on/before dueDate (ready to pay)
 * - open: currently accumulating charges (previous cycle closed, this cycle not yet closed)
 * - future: upcoming billing cycle that hasn't started yet
 */
export function getCardBillLifecycle(
  card: Pick<CreditCard, 'closingDay' | 'dueDay'>,
  billingMonth: string,
  totalBill: number,
  paidAmount: number,
  referenceDate: Date = new Date()
): CardBillLifecycle {
  const { closingDate, dueDate } = getCardBillCycleDates(card, billingMonth);
  const todayISO = toISODate(referenceDate);
  const remaining = Math.max(0, Math.round((totalBill - paidAmount) * 100) / 100);

  const prevCycleClosingDate = getCardBillCycleDates(
    card,
    addMonthsToKey(billingMonth, -1)
  ).closingDate;

  let status: CardBillStatus;
  if (totalBill > 0 && paidAmount >= totalBill - 0.005) {
    status = 'paid';
  } else if (paidAmount > 0) {
    status = 'partial';
  } else if (totalBill > 0 && todayISO > dueDate) {
    status = 'overdue';
  } else if (todayISO >= closingDate) {
    status = 'closed';
  } else if (todayISO < prevCycleClosingDate) {
    status = 'future';
  } else {
    status = 'open';
  }

  return {
    billingMonth,
    closingDate,
    dueDate,
    total: Math.round(totalBill * 100) / 100,
    paid: Math.round(paidAmount * 100) / 100,
    remaining,
    status,
  };
}

/**
 * Computes current committed limit (all unpaid / current & future billing months) for a credit card.
 */
export function getCardUsedLimit(
  transactions: Transaction[],
  cardId: string,
  referenceMonthKey: string,
  payments?: CreditCardBillPayment[]
): number {
  const rawUsed = transactions
    .filter(
      (t) =>
        t.creditCardId === cardId &&
        t.type === 'expense' &&
        (t.billingMonth || t.date.slice(0, 7)) >= referenceMonthKey
    )
    .reduce((sum, t) => sum + t.amount, 0);

  const paidCurrentAndFuture = (payments || [])
    .filter((p) => p.creditCardId === cardId && p.billingMonth >= referenceMonthKey)
    .reduce((sum, p) => sum + p.amount, 0);

  return Math.max(0, Math.round((rawUsed - paidCurrentAndFuture) * 100) / 100);
}

/**
 * Resolves the effective amount of a recurring rule on a specific date (YYYY-MM-DD or Date).
 * Uses the most recent scheduled amount change with `effectiveFrom <= date`,
 * or falls back to the rule's initial `amount`.
 */
export function getRecurringRuleAmountForDate(
  rule: RecurringRule,
  dateOrISO: Date | string
): number {
  const iso = typeof dateOrISO === 'string' ? dateOrISO : toISODate(dateOrISO);
  const changes = rule.amountChanges;
  if (!changes || changes.length === 0) return rule.amount;

  let effective = rule.amount;
  let latestDate = '';
  for (const ch of changes) {
    if (ch.effectiveFrom <= iso && ch.effectiveFrom >= latestDate) {
      latestDate = ch.effectiveFrom;
      effective = ch.amount;
    }
  }
  return effective;
}

/**
 * Resolves the effective amount of a recurring rule for a specific month (YYYY-MM),
 * evaluating on the rule's occurrence date within that month.
 */
export function getRecurringRuleAmountForMonth(
  rule: RecurringRule,
  monthKey: string
): number {
  const [yStr, mStr] = monthKey.split('-');
  const year = parseInt(yStr, 10);
  const month = parseInt(mStr, 10);
  const lastDay = new Date(year, month, 0).getDate();
  const day = String(Math.min(rule.dayOfMonth, lastDay)).padStart(2, '0');
  return getRecurringRuleAmountForDate(rule, `${monthKey}-${day}`);
}

/**
 * Checks if a recurring rule triggers on a specific date.
 */
function ruleTriggersOnDate(rule: RecurringRule, date: Date): boolean {
  if (!rule.active) return false;
  const iso = toISODate(date);
  if (iso < rule.startDate) return false;
  if (rule.endDate && iso > rule.endDate) return false;

  const day = date.getDate();
  const lastDayOfMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const targetDay = Math.min(rule.dayOfMonth, lastDayOfMonth);

  if (rule.frequency === 'monthly') {
    return day === targetDay;
  }
  if (rule.frequency === 'yearly') {
    const start = parseISODate(rule.startDate);
    return date.getMonth() === start.getMonth() && day === targetDay;
  }
  if (rule.frequency === 'weekly' || rule.frequency === 'biweekly') {
    const start = parseISODate(rule.startDate);
    const diffDays = Math.floor((date.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    const step = rule.frequency === 'weekly' ? 7 : 14;
    return diffDays >= 0 && diffDays % step === 0;
  }
  return false;
}

/**
 * Estimates average daily variable spending from the last 60 days of non-fixed expenses.
 */
export function computeAverageDailyVariableExpense(
  state: FinanceState,
  referenceDate: Date
): number {
  const cutoff = new Date(referenceDate);
  cutoff.setDate(cutoff.getDate() - 60);
  const cutoffISO = toISODate(cutoff);
  const refISO = toISODate(referenceDate);

  const recurringDescriptions = new Set(
    state.recurringRules.map((r) => r.description.toLowerCase())
  );

  const variableTotal = state.transactions
    .filter(
      (t) =>
        t.type === 'expense' &&
        !t.creditCardId &&
        t.date >= cutoffISO &&
        t.date <= refISO &&
        !recurringDescriptions.has(t.description.toLowerCase())
    )
    .reduce((sum, t) => sum + t.amount, 0);

  return Math.round((variableTotal / 60) * 100) / 100;
}

/**
 * Computes top-level KPIs (Monarch / Copilot / YNAB inspired).
 */
export function computeFinancialSummary(
  state: FinanceState,
  referenceDate = new Date()
): FinancialSummary {
  const currentMonth = getMonthKey(referenceDate);

  const liquidBalance = state.accounts
    .filter((a) => a.includeInLiquidity && a.type !== 'debt')
    .reduce((sum, a) => sum + a.balance, 0);

  const investedBalance = state.accounts
    .filter((a) => a.type === 'investment' || (a.type === 'savings' && !a.includeInLiquidity))
    .reduce((sum, a) => sum + a.balance, 0);

  const debtBalance = state.accounts
    .filter((a) => a.type === 'debt')
    .reduce((sum, a) => sum + Math.abs(a.balance), 0);

  const netWorth =
    state.accounts
      .filter((a) => a.type !== 'debt')
      .reduce((sum, a) => sum + a.balance, 0) - debtBalance;

  const monthTx = state.transactions.filter((t) => {
    const key = t.creditCardId ? t.billingMonth || t.date.slice(0, 7) : t.date.slice(0, 7);
    return key === currentMonth;
  });

  const monthIncome = monthTx
    .filter((t) => t.type === 'income')
    .reduce((sum, t) => sum + t.amount, 0);

  const monthExpenses = monthTx
    .filter((t) => t.type === 'expense')
    .reduce((sum, t) => sum + t.amount, 0);

  const monthCashFlow = monthIncome - monthExpenses;
  const savingsRate = monthIncome > 0 ? ((monthIncome - monthExpenses) / monthIncome) * 100 : 0;

  // Upcoming fixed bills + credit card bills in next 30 days
  const shortProj = generateShortTermProjection(state, 30, DEFAULT_SCENARIO, referenceDate);
  const upcomingBills30d = shortProj.reduce((sum, p) => sum + p.outflow, 0);

  // Safe to spend = Liquid balance - upcoming fixed commitments in next 15 days - safety reserve (capped at 0)
  const next15Outflows = shortProj
    .slice(0, 15)
    .reduce((sum, p) => {
      const fixedOut = p.events
        .filter((e) => e.amount < 0 && e.source !== 'variable_avg')
        .reduce((s, e) => s + Math.abs(e.amount), 0);
      return sum + fixedOut;
    }, 0);

  const safeToSpend = Math.max(0, liquidBalance - next15Outflows - state.safetyThreshold * 0.5);

  // Runway days: how many days liquid + savings can sustain average monthly expenses
  const monthlyRecurringExp = state.recurringRules
    .filter((r) => r.active && r.type === 'expense')
    .reduce((sum, r) => {
      const effAmount = getRecurringRuleAmountForDate(r, referenceDate);
      return sum + (r.frequency === 'yearly' ? effAmount / 12 : effAmount);
    }, 0);
  const avgDailyVar = computeAverageDailyVariableExpense(state, referenceDate);
  const dailyBurn = Math.max(50, monthlyRecurringExp / 30 + avgDailyVar);
  const totalAccessibleCash = state.accounts
    .filter((a) => a.type === 'checking' || a.type === 'savings' || a.type === 'cash')
    .reduce((sum, a) => sum + a.balance, 0);
  const runwayDays = Math.round(totalAccessibleCash / dailyBurn);

  return {
    liquidBalance,
    investedBalance,
    debtBalance,
    netWorth,
    monthIncome,
    monthExpenses,
    monthCashFlow,
    savingsRate,
    upcomingBills30d,
    safeToSpend,
    runwayDays,
    averageDailyVariableExpense: avgDailyVar,
  };
}

export interface CashCommitmentItem {
  id: string;
  label: string;
  amount: number;
  date?: string;
  kind: 'card_bill' | 'pending_tx' | 'recurring';
}

export interface CashCommitmentBreakdown {
  monthKey: string;
  checkingBalance: number;
  openCardBillsTotal: number;
  pendingExpensesTotal: number;
  unmaterializedRecurringTotal: number;
  totalCommitted: number;
  availableAfterCommitments: number;
  committedRatio: number;
  items: CashCommitmentItem[];
}

/**
 * Reconciles immediate cash (liquid accounts) against everything still left to pay in the current month:
 * 1. Open/unpaid credit card bills for the current month
 * 2. Pending non-card account expenses in the current month
 * 3. Active non-card recurring expenses for the current month not yet materialized in transactions
 */
export function computeCashCommitmentBreakdown(
  state: FinanceState,
  referenceDate = new Date()
): CashCommitmentBreakdown {
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const monthKey = getMonthKey(referenceDate);
  const [yStr, mStr] = monthKey.split('-');
  const year = parseInt(yStr, 10);
  const month = parseInt(mStr, 10);
  const lastDayOfMonth = new Date(year, month, 0).getDate();
  const monthStartISO = `${monthKey}-01`;
  const monthEndISO = `${monthKey}-${String(lastDayOfMonth).padStart(2, '0')}`;

  const checkingBalance = round2(
    state.accounts
      .filter((a) => a.type !== 'debt' && a.includeInLiquidity)
      .reduce((sum, a) => sum + a.balance, 0)
  );

  const benefitAccountIds = new Set(
    state.accounts.filter((a) => a.type === 'benefit').map((a) => a.id)
  );

  const materializedRuleIds = new Set<string>();
  for (const tx of state.transactions) {
    if (tx.recurringRuleId && tx.date.slice(0, 7) === monthKey) {
      materializedRuleIds.add(tx.recurringRuleId);
    }
  }

  const items: CashCommitmentItem[] = [];

  // 1. Open credit card bills for current month
  let openCardBillsTotal = 0;
  for (const card of state.creditCards) {
    const remaining = getCardBillRemainingForMonth(
      state.transactions,
      state.cardBillPayments,
      card.id,
      monthKey
    );
    if (remaining > 0) {
      openCardBillsTotal += remaining;
      const dueDay = String(Math.min(card.dueDay, lastDayOfMonth)).padStart(2, '0');
      items.push({
        id: `card:${card.id}`,
        label: `Fatura ${card.name}`,
        amount: remaining,
        date: `${monthKey}-${dueDay}`,
        kind: 'card_bill',
      });
    }
  }

  // 2. Pending non-card expenses in current month (excluding benefit/VA-VR accounts)
  let pendingExpensesTotal = 0;
  for (const tx of state.transactions) {
    if (
      tx.type === 'expense' &&
      tx.status === 'pending' &&
      !tx.creditCardId &&
      tx.date.slice(0, 7) === monthKey &&
      (!tx.accountId || !benefitAccountIds.has(tx.accountId))
    ) {
      pendingExpensesTotal += tx.amount;
      items.push({
        id: `tx:${tx.id}`,
        label: tx.description,
        amount: tx.amount,
        date: tx.date,
        kind: 'pending_tx',
      });
    }
  }

  // 3. Active non-card recurring expenses for current month not yet materialized
  let unmaterializedRecurringTotal = 0;
  for (const rule of state.recurringRules) {
    if (!rule.active || rule.type !== 'expense' || rule.creditCardId) continue;
    if (rule.accountId && benefitAccountIds.has(rule.accountId)) continue;
    if (materializedRuleIds.has(rule.id)) continue;
    if (rule.startDate > monthEndISO) continue;
    if (rule.endDate && rule.endDate < monthStartISO) continue;

    if (rule.frequency === 'yearly') {
      const start = parseISODate(rule.startDate);
      if (start.getMonth() + 1 !== month) continue;
    }

    const effAmount = getRecurringRuleAmountForMonth(rule, monthKey);
    if (effAmount <= 0) continue;

    const targetDay = String(Math.min(rule.dayOfMonth, lastDayOfMonth)).padStart(2, '0');
    const targetISO = `${monthKey}-${targetDay}`;
    if (targetISO < rule.startDate || (rule.endDate && targetISO > rule.endDate)) continue;

    unmaterializedRecurringTotal += effAmount;
    items.push({
      id: `rec:${rule.id}`,
      label: rule.description,
      amount: effAmount,
      date: targetISO,
      kind: 'recurring',
    });
  }

  openCardBillsTotal = round2(openCardBillsTotal);
  pendingExpensesTotal = round2(pendingExpensesTotal);
  unmaterializedRecurringTotal = round2(unmaterializedRecurringTotal);
  const totalCommitted = round2(
    openCardBillsTotal + pendingExpensesTotal + unmaterializedRecurringTotal
  );
  const availableAfterCommitments = round2(checkingBalance - totalCommitted);
  const committedRatio =
    checkingBalance > 0
      ? Math.min(100, Math.round((totalCommitted / checkingBalance) * 100))
      : totalCommitted > 0
        ? 100
        : 0;

  items.sort((a, b) => (a.date || '').localeCompare(b.date || ''));

  return {
    monthKey,
    checkingBalance,
    openCardBillsTotal,
    pendingExpensesTotal,
    unmaterializedRecurringTotal,
    totalCommitted,
    availableAfterCommitments,
    committedRatio,
    items,
  };
}

/**
 * Generates day-by-day short-term cash flow projection (30, 60, or 90 days)
 * comparing Baseline vs. What-If Scenario without mutating actual transactions.
 */
export function generateShortTermProjection(
  state: FinanceState,
  days: number,
  scenario: ScenarioConfig = DEFAULT_SCENARIO,
  referenceDate = new Date()
): DailyProjectionPoint[] {
  const startLiquid = state.accounts
    .filter((a) => a.includeInLiquidity && a.type !== 'debt')
    .reduce((sum, a) => sum + a.balance, 0);

  const avgDailyVar = computeAverageDailyVariableExpense(state, referenceDate);

  // Track recurring rules already materialized (cleared or pending) per month to avoid double-counting
  const materializedRuleMonths = new Set<string>();
  for (const tx of state.transactions) {
    if (tx.recurringRuleId) {
      materializedRuleMonths.add(`${tx.recurringRuleId}:${tx.date.slice(0, 7)}`);
    }
  }

  let baseRunning = startLiquid;
  let scenRunning = startLiquid;
  const points: DailyProjectionPoint[] = [];

  for (let i = 1; i <= days; i++) {
    const d = new Date(referenceDate);
    d.setDate(d.getDate() + i);
    const iso = toISODate(d);
    const monthKey = getMonthKey(d);
    const dayOfMonth = d.getDate();

    const events: DailyProjectionEvent[] = [];
    let baseIn = 0;
    let baseOut = 0;
    let scenIn = 0;
    let scenOut = 0;

    // 1. Pending actual transactions scheduled for this date (non-credit-card)
    for (const tx of state.transactions) {
      if (tx.status === 'pending' && !tx.creditCardId && tx.date === iso) {
        if (tx.type === 'income') {
          baseIn += tx.amount;
          scenIn += tx.amount;
          events.push({ description: tx.description, amount: tx.amount, source: 'pending', categoryId: tx.categoryId });
        } else if (tx.type === 'expense') {
          baseOut += tx.amount;
          scenOut += tx.amount;
          events.push({ description: tx.description, amount: -tx.amount, source: 'pending', categoryId: tx.categoryId });
        }
      }
    }

    // 2. Recurring rules (direct account cash flows, skipping rules already materialized this month)
    const monthsElapsed = Math.floor(i / 30);
    for (const rule of state.recurringRules) {
      if (rule.creditCardId) continue; // handled via card bill
      if (materializedRuleMonths.has(`${rule.id}:${monthKey}`)) continue;
      if (ruleTriggersOnDate(rule, d)) {
        const effAmount = getRecurringRuleAmountForDate(rule, d);
        if (rule.type === 'income') {
          baseIn += effAmount;
          const isPaused = scenario.incomePauseMonths > 0 && monthsElapsed < scenario.incomePauseMonths;
          const adjusted = isPaused ? 0 : effAmount * (1 + scenario.incomeDeltaPercent / 100);
          scenIn += adjusted;
          events.push({ description: rule.description, amount: effAmount, source: 'recurring', categoryId: rule.categoryId });
        } else {
          baseOut += effAmount;
          const adjusted = rule.isFixed
            ? effAmount
            : effAmount * (1 - scenario.variableExpenseCutPercent / 100);
          scenOut += adjusted;
          events.push({ description: rule.description, amount: -effAmount, source: 'recurring', categoryId: rule.categoryId });
        }
      }
    }

    // 3. Credit card bill due dates
    const lastDayOfMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    for (const card of state.creditCards) {
      if (dayOfMonth === Math.min(card.dueDay, lastDayOfMonth)) {
        // Actual + installment transactions already billed to this month
        const actualBill = getCardBillForMonth(state.transactions, card.id, monthKey);
        const alreadyPaid = getCardBillPaidForMonth(state.cardBillPayments, card.id, monthKey);
        // Plus recurring card subscriptions
        const recurringCardTotal = state.recurringRules
          .filter((r) => r.active && r.creditCardId === card.id && r.type === 'expense')
          .reduce((s, r) => s + getRecurringRuleAmountForMonth(r, monthKey), 0);
        const grossBill = actualBill > 0 ? Math.max(actualBill, recurringCardTotal) : recurringCardTotal;
        const totalBill = Math.max(0, Math.round((grossBill - alreadyPaid) * 100) / 100);

        if (totalBill > 0) {
          baseOut += totalBill;
          const scenBill = totalBill * (1 - (scenario.variableExpenseCutPercent * 0.4) / 100);
          scenOut += scenBill;
          events.push({
            description: `Fatura ${card.name}`,
            amount: -totalBill,
            source: 'card_bill',
          });
        }
      }
    }

    // 4. Probabilistic daily variable spending baseline (smoothed weekly on Fridays/Sundays or daily)
    if (avgDailyVar > 0) {
      baseOut += avgDailyVar;
      scenOut += avgDailyVar * (1 - scenario.variableExpenseCutPercent / 100);
    }

    // 5. Scenario one-time event (placed on day 15 of target month offset)
    const targetDayIndex = scenario.oneTimeEventMonthOffset * 30 + 15;
    if (scenario.oneTimeEventAmount !== 0 && i === targetDayIndex) {
      if (scenario.oneTimeEventAmount > 0) {
        scenIn += scenario.oneTimeEventAmount;
      } else {
        scenOut += Math.abs(scenario.oneTimeEventAmount);
      }
      events.push({
        description: `[Cenário] ${scenario.oneTimeEventLabel}`,
        amount: scenario.oneTimeEventAmount,
        source: 'scenario',
      });
    }

    // 6. Scenario extra monthly investment transfer on day 10
    if (scenario.extraMonthlyInvestment > 0 && dayOfMonth === 10) {
      scenOut += scenario.extraMonthlyInvestment;
      events.push({
        description: '[Cenário] Aporte extra em investimentos',
        amount: -scenario.extraMonthlyInvestment,
        source: 'scenario',
      });
    }

    baseRunning = Math.round((baseRunning + baseIn - baseOut) * 100) / 100;
    scenRunning = Math.round((scenRunning + scenIn - scenOut) * 100) / 100;

    points.push({
      date: iso,
      label: formatShortDateBR(iso),
      inflow: Math.round(baseIn * 100) / 100,
      outflow: Math.round(baseOut * 100) / 100,
      baselineBalance: baseRunning,
      scenarioBalance: scenRunning,
      events,
    });
  }

  return points;
}

/**
 * Generates long-term monthly projection (12 to 60 months) for Liquid Cash, Investments (compounded),
 * and Total Net Worth, comparing Baseline vs. What-If Scenario.
 */
export function generateLongTermProjection(
  state: FinanceState,
  months: number,
  scenario: ScenarioConfig = DEFAULT_SCENARIO,
  referenceDate = new Date()
): MonthlyProjectionPoint[] {
  const startMonthKey = getMonthKey(referenceDate);

  let baseCash = state.accounts
    .filter((a) => a.includeInLiquidity && a.type !== 'debt')
    .reduce((s, a) => s + a.balance, 0);

  let baseInv = state.accounts
    .filter((a) => a.type === 'investment' || (a.type === 'savings' && !a.includeInLiquidity))
    .reduce((s, a) => s + a.balance, 0);

  const debtTotal = state.accounts
    .filter((a) => a.type === 'debt')
    .reduce((s, a) => s + Math.abs(a.balance), 0);

  let scenCash = baseCash;
  let scenInv = baseInv;

  const avgDailyVar = computeAverageDailyVariableExpense(state, referenceDate);

  // Baseline return rate weighted from investment accounts (default 10% a.a.)
  const baseAnnualReturn = 10.0;
  const baseMonthlyRate = Math.pow(1 + baseAnnualReturn / 100, 1 / 12) - 1;
  const scenMonthlyRate = Math.pow(1 + scenario.annualInvestmentReturn / 100, 1 / 12) - 1;
  const monthlyInflation = Math.pow(1 + scenario.annualInflationRate / 100, 1 / 12) - 1;

  const monthlyGoalContribution = state.goals.reduce((s, g) => s + g.monthlyContribution, 0);

  const points: MonthlyProjectionPoint[] = [];

  for (let m = 1; m <= months; m++) {
    const monthKey = addMonthsToKey(startMonthKey, m);
    const inflationFactor = Math.pow(1 + monthlyInflation, m);

    const monthlyRecurringIncome = state.recurringRules
      .filter((r) => r.active && r.type === 'income')
      .reduce((s, r) => {
        const eff = getRecurringRuleAmountForMonth(r, monthKey);
        return s + (r.frequency === 'yearly' ? eff / 12 : r.frequency === 'biweekly' ? eff * 2 : r.frequency === 'weekly' ? eff * 4 : eff);
      }, 0);

    const monthlyFixedExpense = state.recurringRules
      .filter((r) => r.active && r.type === 'expense' && r.isFixed)
      .reduce((s, r) => {
        const eff = getRecurringRuleAmountForMonth(r, monthKey);
        return s + (r.frequency === 'yearly' ? eff / 12 : r.frequency === 'biweekly' ? eff * 2 : r.frequency === 'weekly' ? eff * 4 : eff);
      }, 0);

    const monthlyVariableRecurring = state.recurringRules
      .filter((r) => r.active && r.type === 'expense' && !r.isFixed)
      .reduce((s, r) => {
        const eff = getRecurringRuleAmountForMonth(r, monthKey);
        return s + (r.frequency === 'yearly' ? eff / 12 : r.frequency === 'biweekly' ? eff * 2 : r.frequency === 'weekly' ? eff * 4 : eff);
      }, 0);

    const monthlyVariableBaseline = monthlyVariableRecurring + avgDailyVar * 30;

    // Existing future card installments in this month (minus any already paid)
    const cardBillTotal = state.creditCards.reduce(
      (sum, c) =>
        sum + getCardBillRemainingForMonth(state.transactions, state.cardBillPayments, c.id, monthKey),
      0
    );

    const baseIncome = monthlyRecurringIncome;
    const baseExpenses =
      monthlyFixedExpense * inflationFactor +
      monthlyVariableBaseline * inflationFactor +
      cardBillTotal;

    const baseSurplus = baseIncome - baseExpenses;
    const baseAutoInvest = Math.min(Math.max(0, baseSurplus), monthlyGoalContribution);

    baseCash += baseSurplus - baseAutoInvest;
    baseInv = baseInv * (1 + baseMonthlyRate) + baseAutoInvest;

    // Scenario branch
    const isPaused = scenario.incomePauseMonths > 0 && m <= scenario.incomePauseMonths;
    const scenIncome = isPaused ? 0 : baseIncome * (1 + scenario.incomeDeltaPercent / 100);
    const scenExpenses =
      monthlyFixedExpense * inflationFactor +
      monthlyVariableBaseline * (1 - scenario.variableExpenseCutPercent / 100) * inflationFactor +
      cardBillTotal;

    let oneTimeDelta = 0;
    if (scenario.oneTimeEventAmount !== 0 && m === scenario.oneTimeEventMonthOffset) {
      oneTimeDelta = scenario.oneTimeEventAmount;
    }

    const scenSurplus = scenIncome - scenExpenses + oneTimeDelta;
    const scenInvestContribution = Math.max(0, baseAutoInvest + scenario.extraMonthlyInvestment);

    scenCash += scenSurplus - scenInvestContribution;
    scenInv = scenInv * (1 + scenMonthlyRate) + scenInvestContribution;

    points.push({
      month: monthKey,
      label: formatMonthLabel(monthKey),
      baselineCash: Math.round(baseCash),
      baselineInvestments: Math.round(baseInv),
      baselineNetWorth: Math.round(baseCash + baseInv - debtTotal),
      scenarioCash: Math.round(scenCash),
      scenarioInvestments: Math.round(scenInv),
      scenarioNetWorth: Math.round(scenCash + scenInv - debtTotal),
      projectedIncome: Math.round(baseIncome),
      projectedExpenses: Math.round(baseExpenses),
      cardBillTotal: Math.round(cardBillTotal),
    });
  }

  return points;
}

/**
 * Splits a BRL amount across `installments` using exact integer cent math,
 * placing any remainder cents on the first installment (Brazilian standard).
 */
export function splitInstallmentAmounts(totalAmount: number, installments: number): number[] {
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
    throw new Error('O valor da compra deve ser maior que zero.');
  }
  if (!Number.isInteger(installments) || installments < 1 || installments > 48) {
    throw new Error('O número de parcelas deve ser um inteiro entre 1 e 48.');
  }

  const totalCents = Math.round(totalAmount * 100);
  const baseCents = Math.floor(totalCents / installments);
  const remainderCents = totalCents % installments;

  const result: number[] = [];
  for (let i = 0; i < installments; i++) {
    const cents = i === 0 ? baseCents + remainderCents : baseCents;
    result.push(cents / 100);
  }
  return result;
}

/**
 * Pure, read-only ephemeral simulation of a potential purchase (cash account or credit card
 * 1x..Nx installments) comparing Baseline vs. With Purchase without mutating `FinanceState`.
 */
export function simulatePurchaseProjection(
  state: FinanceState,
  input: PurchaseSimulationInput,
  referenceDate = new Date()
): PurchaseSimulationResult {
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('O valor da compra deve ser maior que zero.');
  }

  const installments = Math.trunc(input.installments);
  if (!Number.isInteger(installments) || installments < 1 || installments > 48) {
    throw new Error('O número de parcelas deve estar entre 1 e 48.');
  }
  if (input.paymentMethod === 'account' && installments > 1) {
    throw new Error('Compras à vista em conta bancária aceitam apenas 1 parcela.');
  }

  const months = Math.trunc(input.months);
  if (!Number.isInteger(months) || months < 1 || months > 60) {
    throw new Error('O horizonte da simulação deve estar entre 1 e 60 meses.');
  }

  const account =
    input.paymentMethod === 'account'
      ? state.accounts.find((a) => a.id === input.accountId)
      : undefined;
  const card =
    input.paymentMethod === 'credit_card'
      ? state.creditCards.find((c) => c.id === input.creditCardId)
      : undefined;

  if (input.paymentMethod === 'account' && !account) {
    throw new Error('Conta bancária selecionada não encontrada.');
  }
  if (input.paymentMethod === 'credit_card' && !card) {
    throw new Error('Cartão de crédito selecionado não encontrado.');
  }

  const startMonthKey = getMonthKey(referenceDate);
  const purchaseDate = input.purchaseDate || toISODate(referenceDate);
  const description = input.description.trim() || 'Compra simulada';

  const startCash = state.accounts
    .filter((a) => a.includeInLiquidity && a.type !== 'debt')
    .reduce((s, a) => s + a.balance, 0);

  const avgDailyVar = computeAverageDailyVariableExpense(state, referenceDate);
  const monthlyGoalContribution = state.goals.reduce((s, g) => s + g.monthlyContribution, 0);
  const monthlyInflation = Math.pow(1 + DEFAULT_SCENARIO.annualInflationRate / 100, 1 / 12) - 1;

  const impactByMonth = new Map<string, number>();
  let firstBillingMonth: string | undefined;
  let creditCardImpact: PurchaseCreditCardImpact | null = null;

  if (input.paymentMethod === 'account') {
    const purchaseMonth = getMonthKey(purchaseDate);
    const effectiveMonth = purchaseMonth < startMonthKey ? startMonthKey : purchaseMonth;
    impactByMonth.set(effectiveMonth, Math.round(input.amount * 100) / 100);
  } else if (card) {
    firstBillingMonth = computeBillingMonth(purchaseDate, card.closingDay, card.dueDay);
    const splits = splitInstallmentAmounts(input.amount, installments);

    const installmentSchedule: PurchaseInstallmentImpact[] = splits.map((amt, idx) => {
      const billingMonth = addMonthsToKey(firstBillingMonth!, idx);
      const baselineInvoice = getCardBillForMonth(state.transactions, card.id, billingMonth);
      const simulatedInvoice = Math.round((baselineInvoice + amt) * 100) / 100;

      const targetMonth = billingMonth < startMonthKey ? startMonthKey : billingMonth;
      impactByMonth.set(
        targetMonth,
        Math.round(((impactByMonth.get(targetMonth) || 0) + amt) * 100) / 100
      );

      return {
        installmentNumber: idx + 1,
        totalInstallments: installments,
        billingMonth,
        label: formatMonthLabel(billingMonth),
        amount: amt,
        baselineInvoice: Math.round(baselineInvoice * 100) / 100,
        simulatedInvoice,
      };
    });

    const usedLimitBefore = Math.round(
      getCardUsedLimit(state.transactions, card.id, startMonthKey, state.cardBillPayments) * 100
    ) / 100;
    const usedLimitAfter = Math.round((usedLimitBefore + input.amount) * 100) / 100;

    creditCardImpact = {
      creditCardId: card.id,
      creditCardName: card.name,
      closingDay: card.closingDay,
      dueDay: card.dueDay,
      limit: card.limit,
      usedLimitBefore,
      usedLimitAfter,
      availableLimitBefore: Math.max(0, Math.round((card.limit - usedLimitBefore) * 100) / 100),
      availableLimitAfter: Math.round((card.limit - usedLimitAfter) * 100) / 100,
      exceedsLimit: usedLimitAfter > card.limit,
      installments: installmentSchedule,
    };
  }

  let baseCash = startCash;
  let simCash = startCash;
  const points: PurchaseProjectionPoint[] = [];

  for (let m = 0; m < months; m++) {
    const monthKey = addMonthsToKey(startMonthKey, m);
    const allCardsBill = state.creditCards.reduce(
      (sum, c) =>
        sum + getCardBillRemainingForMonth(state.transactions, state.cardBillPayments, c.id, monthKey),
      0
    );
    const monthlyPurchaseImpact = impactByMonth.get(monthKey) || 0;

    if (m === 0) {
      simCash -= monthlyPurchaseImpact;
    } else {
      const inflationFactor = Math.pow(1 + monthlyInflation, m);
      const toMonthly = (r: RecurringRule) => {
        const eff = getRecurringRuleAmountForMonth(r, monthKey);
        return r.frequency === 'yearly'
          ? eff / 12
          : r.frequency === 'biweekly'
            ? eff * 2
            : r.frequency === 'weekly'
              ? eff * 4
              : eff;
      };
      const monthlyRecurringIncome = state.recurringRules
        .filter((r) => r.active && r.type === 'income')
        .reduce((s, r) => s + toMonthly(r), 0);
      const monthlyFixedExpense = state.recurringRules
        .filter((r) => r.active && r.type === 'expense' && r.isFixed)
        .reduce((s, r) => s + toMonthly(r), 0);
      const monthlyVariableRecurring = state.recurringRules
        .filter((r) => r.active && r.type === 'expense' && !r.isFixed)
        .reduce((s, r) => s + toMonthly(r), 0);
      const monthlyVariableBaseline = monthlyVariableRecurring + avgDailyVar * 30;

      const baseExpenses =
        monthlyFixedExpense * inflationFactor +
        monthlyVariableBaseline * inflationFactor +
        allCardsBill;
      const baseSurplus = monthlyRecurringIncome - baseExpenses;
      const baseAutoInvest = Math.min(Math.max(0, baseSurplus), monthlyGoalContribution);
      const netBaseChange = baseSurplus - baseAutoInvest;

      baseCash += netBaseChange;
      simCash += netBaseChange - monthlyPurchaseImpact;
    }

    const roundedBase = Math.round(baseCash * 100) / 100;
    const roundedSim = Math.round(simCash * 100) / 100;

    const baselineCardBill = card
      ? Math.round(getCardBillForMonth(state.transactions, card.id, monthKey) * 100) / 100
      : Math.round(allCardsBill * 100) / 100;
    const simulatedCardBill = card
      ? Math.round((baselineCardBill + monthlyPurchaseImpact) * 100) / 100
      : baselineCardBill;

    points.push({
      month: monthKey,
      label: formatMonthLabel(monthKey),
      baselineBalance: roundedBase,
      simulatedBalance: roundedSim,
      delta: Math.round((roundedSim - roundedBase) * 100) / 100,
      monthlyPurchaseImpact: Math.round(monthlyPurchaseImpact * 100) / 100,
      baselineCardBill,
      simulatedCardBill,
      isNegative: roundedSim < 0,
      isBelowSafetyThreshold: roundedSim < state.safetyThreshold,
    });
  }

  const last = points[points.length - 1];
  const minBase = points.reduce(
    (min, p) => (p.baselineBalance < min.baselineBalance ? p : min),
    points[0]
  );
  const minSim = points.reduce(
    (min, p) => (p.simulatedBalance < min.simulatedBalance ? p : min),
    points[0]
  );
  const firstNeg = points.find((p) => p.isNegative);
  const firstBelow = points.find((p) => p.isBelowSafetyThreshold);

  const goesNegative = Boolean(firstNeg);
  const belowSafetyThreshold = Boolean(firstBelow);
  const exceedsLimit = Boolean(creditCardImpact?.exceedsLimit);

  const status: 'safe' | 'warning' | 'danger' = goesNegative
    ? 'danger'
    : belowSafetyThreshold || exceedsLimit
      ? 'warning'
      : 'safe';

  return {
    input: {
      ...input,
      description,
      purchaseDate,
      installments,
      months,
    },
    startingLiquidBalance: Math.round(startCash * 100) / 100,
    safetyThreshold: state.safetyThreshold,
    firstBillingMonth,
    endingBaselineBalance: last.baselineBalance,
    endingSimulatedBalance: last.simulatedBalance,
    finalDelta: last.delta,
    minBaselineBalance: minBase.baselineBalance,
    minBaselineMonth: minBase.month,
    minSimulatedBalance: minSim.simulatedBalance,
    minSimulatedMonth: minSim.month,
    goesNegative,
    belowSafetyThreshold,
    firstNegativeMonth: firstNeg?.month,
    firstBelowSafetyMonth: firstBelow?.month,
    status,
    creditCardImpact,
    points,
  };
}
