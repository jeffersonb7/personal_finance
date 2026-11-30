import {
  DailyProjectionEvent,
  DailyProjectionPoint,
  FinanceState,
  MonthlyProjectionPoint,
  RecurringRule,
  ScenarioConfig,
  Transaction,
} from '../types/finance';
import {
  addMonthsToKey,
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
 * Computes current committed limit (all unpaid / current & future billing months) for a credit card.
 */
export function getCardUsedLimit(
  transactions: Transaction[],
  cardId: string,
  referenceMonthKey: string
): number {
  return transactions
    .filter(
      (t) =>
        t.creditCardId === cardId &&
        t.type === 'expense' &&
        (t.billingMonth || t.date.slice(0, 7)) >= referenceMonthKey
    )
    .reduce((sum, t) => sum + t.amount, 0);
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
    .reduce((sum, r) => sum + (r.frequency === 'yearly' ? r.amount / 12 : r.amount), 0);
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

    // 2. Recurring rules (direct account cash flows)
    const monthsElapsed = Math.floor(i / 30);
    for (const rule of state.recurringRules) {
      if (rule.creditCardId) continue; // handled via card bill
      if (ruleTriggersOnDate(rule, d)) {
        if (rule.type === 'income') {
          baseIn += rule.amount;
          const isPaused = scenario.incomePauseMonths > 0 && monthsElapsed < scenario.incomePauseMonths;
          const adjusted = isPaused ? 0 : rule.amount * (1 + scenario.incomeDeltaPercent / 100);
          scenIn += adjusted;
          events.push({ description: rule.description, amount: rule.amount, source: 'recurring', categoryId: rule.categoryId });
        } else {
          baseOut += rule.amount;
          const adjusted = rule.isFixed
            ? rule.amount
            : rule.amount * (1 - scenario.variableExpenseCutPercent / 100);
          scenOut += adjusted;
          events.push({ description: rule.description, amount: -rule.amount, source: 'recurring', categoryId: rule.categoryId });
        }
      }
    }

    // 3. Credit card bill due dates
    for (const card of state.creditCards) {
      if (dayOfMonth === card.dueDay) {
        // Actual + installment transactions already billed to this month
        const actualBill = getCardBillForMonth(state.transactions, card.id, monthKey);
        // Plus recurring card subscriptions
        const recurringCardTotal = state.recurringRules
          .filter((r) => r.active && r.creditCardId === card.id && r.type === 'expense')
          .reduce((s, r) => s + r.amount, 0);
        const totalBill = actualBill > 0 ? Math.max(actualBill, recurringCardTotal) : recurringCardTotal;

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

  const monthlyRecurringIncome = state.recurringRules
    .filter((r) => r.active && r.type === 'income')
    .reduce((s, r) => s + (r.frequency === 'yearly' ? r.amount / 12 : r.frequency === 'biweekly' ? r.amount * 2 : r.amount), 0);

  const monthlyFixedExpense = state.recurringRules
    .filter((r) => r.active && r.type === 'expense' && r.isFixed)
    .reduce((s, r) => s + (r.frequency === 'yearly' ? r.amount / 12 : r.amount), 0);

  const monthlyVariableRecurring = state.recurringRules
    .filter((r) => r.active && r.type === 'expense' && !r.isFixed)
    .reduce((s, r) => s + (r.frequency === 'yearly' ? r.amount / 12 : r.amount), 0);

  const avgDailyVar = computeAverageDailyVariableExpense(state, referenceDate);
  const monthlyVariableBaseline = monthlyVariableRecurring + avgDailyVar * 30;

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

    // Existing future card installments in this month
    const cardBillTotal = state.creditCards.reduce(
      (sum, c) => sum + getCardBillForMonth(state.transactions, c.id, monthKey),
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
