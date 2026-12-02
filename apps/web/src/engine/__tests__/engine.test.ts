import { describe, expect, it } from 'vitest';
import { createSeedState } from '../../data/seed';
import { computeBillingMonth } from '../formatters';
import { parseQuickEntry } from '../quickParser';
import {
  computeFinancialSummary,
  DEFAULT_SCENARIO,
  generateLongTermProjection,
  generateShortTermProjection,
  getCardBillLifecycle,
  getCardBillPaidForMonth,
  getCardBillRemainingForMonth,
  getCardBillStatus,
  getCardUsedLimit,
  getRecurringRuleAmountForDate,
  getRecurringRuleAmountForMonth,
} from '../projections';
import { generateNotifications } from '../notifications';
import { RecurringRule } from '../../types/finance';

describe('FinVista Financial Engine', () => {
  it('computes Brazilian credit card billing month correctly around closingDay and dueDay', () => {
    // Card closes day 24, due day 1 (next calendar month)
    expect(computeBillingMonth('2026-05-10', 24, 1)).toBe('2026-06');
    expect(computeBillingMonth('2026-05-24', 24, 1)).toBe('2026-07');

    // Card closes day 12, due day 20 (same calendar month)
    expect(computeBillingMonth('2026-05-10', 12, 20)).toBe('2026-05');
    expect(computeBillingMonth('2026-05-15', 12, 20)).toBe('2026-06');
  });

  it('parses natural-language Portuguese quick entries with installments and accounts', () => {
    const seed = createSeedState();

    const p1 = parseQuickEntry('Notebook 3600 12x cartão', seed.categories, seed.accounts, seed.creditCards);
    expect(p1.amount).toBe(3600);
    expect(p1.installments).toBe(12);
    expect(p1.type).toBe('expense');
    expect(p1.creditCardId).toBeTruthy();

    const p2 = parseQuickEntry('Freela design +1250,50 itau', seed.categories, seed.accounts, seed.creditCards);
    expect(p2.amount).toBe(1250.5);
    expect(p2.type).toBe('income');
    expect(p2.categoryId).toBe('cat_freelance');
  });

  it('computes net worth, safe-to-spend, and runway days without NaN', () => {
    const seed = createSeedState();
    const summary = computeFinancialSummary(seed, new Date(2026, 4, 15));

    expect(summary.liquidBalance).toBeGreaterThan(0);
    expect(summary.netWorth).toBeGreaterThan(0);
    expect(summary.runwayDays).toBeGreaterThan(30);
    expect(Number.isNaN(summary.safeToSpend)).toBe(false);
  });

  it('generates short-term and long-term projections with What-If scenario divergence', () => {
    const seed = createSeedState();
    const refDate = new Date(2026, 4, 15);

    const stressScenario = {
      ...DEFAULT_SCENARIO,
      incomePauseMonths: 3,
      oneTimeEventAmount: -10000,
      oneTimeEventMonthOffset: 1,
    };

    const shortProj = generateShortTermProjection(seed, 60, stressScenario, refDate);
    expect(shortProj).toHaveLength(60);
    expect(shortProj[59].scenarioBalance).toBeLessThan(shortProj[59].baselineBalance);

    const optimisticScenario = {
      ...DEFAULT_SCENARIO,
      incomeDeltaPercent: 20,
      variableExpenseCutPercent: 20,
      extraMonthlyInvestment: 1500,
      annualInvestmentReturn: 13,
    };

    const longProj = generateLongTermProjection(seed, 36, optimisticScenario, refDate);
    expect(longProj).toHaveLength(36);
    expect(longProj[35].scenarioNetWorth).toBeGreaterThan(longProj[35].baselineNetWorth);
  });

  it('resolves recurring rule effective amount with 1 and multiple scheduled amount changes (FV-020)', () => {
    const baseRule: RecurringRule = {
      id: 'rec_rent',
      description: 'Aluguel',
      amount: 2000,
      type: 'expense',
      categoryId: 'cat_housing',
      accountId: 'acc_1',
      frequency: 'monthly',
      dayOfMonth: 10,
      startDate: '2026-01-01',
      active: true,
      isFixed: true,
      amountChanges: [
        { id: 'c1', recurringRuleId: 'rec_rent', amount: 2250, effectiveFrom: '2026-06-01', note: 'IGPM' },
      ],
    };

    // Single scheduled change
    expect(getRecurringRuleAmountForDate(baseRule, '2026-05-10')).toBe(2000);
    expect(getRecurringRuleAmountForDate(baseRule, '2026-06-01')).toBe(2250);
    expect(getRecurringRuleAmountForMonth(baseRule, '2026-05')).toBe(2000);
    expect(getRecurringRuleAmountForMonth(baseRule, '2026-06')).toBe(2250);

    // Multiple scheduled changes (even if unsorted)
    const multiRule: RecurringRule = {
      ...baseRule,
      amountChanges: [
        { id: 'c2', recurringRuleId: 'rec_rent', amount: 2600, effectiveFrom: '2026-10-01' },
        { id: 'c1', recurringRuleId: 'rec_rent', amount: 2250, effectiveFrom: '2026-06-01' },
      ],
    };

    expect(getRecurringRuleAmountForMonth(multiRule, '2026-05')).toBe(2000);
    expect(getRecurringRuleAmountForMonth(multiRule, '2026-06')).toBe(2250);
    expect(getRecurringRuleAmountForMonth(multiRule, '2026-09')).toBe(2250);
    expect(getRecurringRuleAmountForMonth(multiRule, '2026-10')).toBe(2600);
    expect(getRecurringRuleAmountForMonth(multiRule, '2027-01')).toBe(2600);

    // Projections reflect scheduled changes on/after effectiveFrom
    const seed = createSeedState();
    const state = {
      ...seed,
      transactions: [],
      creditCards: [],
      recurringRules: [multiRule],
    };

    const shortProj = generateShortTermProjection(state, 45, DEFAULT_SCENARIO, new Date(2026, 4, 1));
    const may10 = shortProj.find((p) => p.date === '2026-05-10');
    const jun10 = shortProj.find((p) => p.date === '2026-06-10');
    expect(may10?.events.find((e) => e.description === 'Aluguel')?.amount).toBe(-2000);
    expect(jun10?.events.find((e) => e.description === 'Aluguel')?.amount).toBe(-2250);

    const zeroInfl = { ...DEFAULT_SCENARIO, annualInflationRate: 0 };
    const longProj = generateLongTermProjection(state, 6, zeroInfl, new Date(2026, 3, 15));
    const mayPoint = longProj.find((p) => p.month === '2026-05');
    const junPoint = longProj.find((p) => p.month === '2026-06');
    const octPoint = longProj.find((p) => p.month === '2026-10');
    expect(mayPoint?.projectedExpenses).toBe(2000);
    expect(junPoint?.projectedExpenses).toBe(2250);
    expect(octPoint?.projectedExpenses).toBe(2600);
  });

  it('tracks paid and partial credit card bills, frees card limit, and omits paid bills from projections and due alerts', () => {
    const seed = createSeedState();
    const card = seed.creditCards[0];
    const acc = seed.accounts[0];

    const baseState = {
      ...seed,
      accounts: [{ ...acc, balance: 10000, includeInLiquidity: true }],
      creditCards: [{ ...card, dueDay: 10, closingDay: 3 }],
      recurringRules: [],
      transactions: [
        {
          id: 'tx_card_1',
          description: 'Mercado',
          amount: 1200,
          type: 'expense' as const,
          date: '2026-05-02',
          categoryId: 'cat_food',
          creditCardId: card.id,
          billingMonth: '2026-05',
          status: 'cleared' as const,
        },
        {
          id: 'tx_card_2',
          description: 'Parcela Futura',
          amount: 500,
          type: 'expense' as const,
          date: '2026-05-02',
          categoryId: 'cat_shopping',
          creditCardId: card.id,
          billingMonth: '2026-06',
          status: 'pending' as const,
        },
      ],
      cardBillPayments: [],
    };

    // Before payment: used limit = 1700, remaining = 1200, status = open
    expect(getCardUsedLimit(baseState.transactions, card.id, '2026-05', baseState.cardBillPayments)).toBe(1700);
    expect(getCardBillRemainingForMonth(baseState.transactions, baseState.cardBillPayments, card.id, '2026-05')).toBe(1200);
    expect(getCardBillStatus(1200, 0)).toBe('open');

    // Partial payment of R$ 500
    const partialPayments = [
      {
        id: 'cbp_1',
        creditCardId: card.id,
        accountId: acc.id,
        billingMonth: '2026-05',
        amount: 500,
        paidOn: '2026-05-05',
      },
    ];
    expect(getCardBillPaidForMonth(partialPayments, card.id, '2026-05')).toBe(500);
    expect(getCardBillRemainingForMonth(baseState.transactions, partialPayments, card.id, '2026-05')).toBe(700);
    expect(getCardBillStatus(1200, 500)).toBe('partial');
    expect(getCardUsedLimit(baseState.transactions, card.id, '2026-05', partialPayments)).toBe(1200);

    // Full payment of remaining R$ 700
    const fullPayments = [
      ...partialPayments,
      {
        id: 'cbp_2',
        creditCardId: card.id,
        accountId: acc.id,
        billingMonth: '2026-05',
        amount: 700,
        paidOn: '2026-05-08',
      },
    ];
    const paidState = { ...baseState, cardBillPayments: fullPayments };
    expect(getCardBillRemainingForMonth(paidState.transactions, paidState.cardBillPayments, card.id, '2026-05')).toBe(0);
    expect(getCardBillStatus(1200, 1200)).toBe('paid');
    expect(getCardUsedLimit(paidState.transactions, card.id, '2026-05', paidState.cardBillPayments)).toBe(500);

    // Short-term projection around dueDay (2026-05-10) should NOT deduct the already-paid bill
    const proj = generateShortTermProjection(paidState, 10, DEFAULT_SCENARIO, new Date(2026, 4, 5));
    const duePoint = proj.find((p) => p.date === '2026-05-10');
    expect(duePoint?.events.some((e) => e.source === 'card_bill')).toBe(false);

    // Notifications on 2026-05-09 (D-1) should NOT emit a card-due alert for a paid bill
    const notifs = generateNotifications(paidState, new Date(2026, 4, 9));
    expect(notifs.some((n) => n.id === `card-due-${card.id}-2026-05`)).toBe(false);
  });

  it('derives closed, overdue, open, future, partial, and paid bill lifecycle from closingDay and dueDay', () => {
    // Nubank-like card: closes day 24, due day 5 of next month
    const nubank = { closingDay: 24, dueDay: 5 };

    // On 2026-12-02:
    // - 2026-12 closed on 2026-11-24 and is due 2026-12-05 -> closed
    const decClosed = getCardBillLifecycle(nubank, '2026-12', 381.48, 0, new Date(2026, 11, 2));
    expect(decClosed.closingDate).toBe('2026-11-24');
    expect(decClosed.dueDate).toBe('2026-12-05');
    expect(decClosed.status).toBe('closed');

    // - 2027-01 closes on 2026-12-24 -> open (currently accumulating)
    const janOpen = getCardBillLifecycle(nubank, '2027-01', 120, 0, new Date(2026, 11, 2));
    expect(janOpen.status).toBe('open');

    // - 2027-02 closes on 2027-01-24 -> future
    const febFuture = getCardBillLifecycle(nubank, '2027-02', 120, 0, new Date(2026, 11, 2));
    expect(febFuture.status).toBe('future');

    // On 2026-12-06 (past dueDate 2026-12-05) -> overdue
    const decOverdue = getCardBillLifecycle(nubank, '2026-12', 381.48, 0, new Date(2026, 11, 6));
    expect(decOverdue.status).toBe('overdue');

    // Partial & paid override closed/overdue
    expect(getCardBillLifecycle(nubank, '2026-12', 381.48, 100, new Date(2026, 11, 6)).status).toBe('partial');
    expect(getCardBillLifecycle(nubank, '2026-12', 381.48, 381.48, new Date(2026, 11, 6)).status).toBe('paid');
  });
});
