import { describe, expect, it } from 'vitest';
import { computeCardSpendingTimeline } from '../cardTimeline';
import { CreditCard, FinanceState, RecurringRule, Transaction } from '../../types/finance';

function makeBaseState(overrides: Partial<FinanceState> = {}): FinanceState {
  return {
    accounts: [],
    creditCards: [],
    cardBillPayments: [],
    categories: [],
    transactions: [],
    recurringRules: [],
    goals: [],
    safetyThreshold: 5000,
    ...overrides,
  };
}

const cardA: CreditCard = {
  id: 'card_nubank',
  name: 'Nubank Ultravioleta',
  institution: 'Nubank',
  brand: 'Mastercard',
  limit: 15000,
  closingDay: 24,
  dueDay: 1, // due in next calendar month
  color: '#6E6282',
  defaultAccountId: 'acc_1',
};

const cardB: CreditCard = {
  id: 'card_itau',
  name: 'Itaú Personnalité',
  institution: 'Itaú',
  brand: 'Visa',
  limit: 20000,
  closingDay: 12,
  dueDay: 20, // due in same calendar month
  color: '#2B5F8A',
  defaultAccountId: 'acc_1',
};

describe('computeCardSpendingTimeline', () => {
  const refDate = new Date(2026, 5, 15); // 2026-06-15

  it('handles empty creditCards gracefully without errors', () => {
    const result = computeCardSpendingTimeline(makeBaseState(), {
      pastMonths: 2,
      futureMonths: 3,
      referenceDate: refDate,
    });

    expect(result.currentMonth).toBe('2026-06');
    expect(result.cards).toEqual([]);
    expect(result.points).toHaveLength(6);
    expect(result.hasAnySpending).toBe(false);
    expect(result.grandTotal).toBe(0);
    expect(result.currentMonthTotal).toBe(0);
    expect(result.peakMonth).toBeNull();
  });

  it('returns hasAnySpending=false when cards exist but have no spending in window', () => {
    const result = computeCardSpendingTimeline(
      makeBaseState({ creditCards: [cardA, cardB] }),
      { pastMonths: 1, futureMonths: 2, referenceDate: refDate }
    );

    expect(result.cards).toHaveLength(2);
    expect(result.cards[0].color).toBe('#6E6282');
    expect(result.cards[1].color).toBe('#2B5F8A');
    expect(result.hasAnySpending).toBe(false);
    expect(result.points.every((p) => p.total === 0)).toBe(true);
  });

  it('aggregates one-off purchases and future installments per card and billingMonth', () => {
    const transactions: Transaction[] = [
      // Past month (2026-05)
      {
        id: 't1',
        description: 'Restaurante',
        amount: 250.5,
        type: 'expense',
        date: '2026-04-18',
        categoryId: 'cat_food',
        creditCardId: cardA.id,
        billingMonth: '2026-05',
        status: 'cleared',
      },
      // Current month (2026-06) on both cards
      {
        id: 't2',
        description: 'Notebook 1/3',
        amount: 1000,
        type: 'expense',
        date: '2026-05-10',
        categoryId: 'cat_shopping',
        creditCardId: cardA.id,
        billingMonth: '2026-06',
        status: 'pending',
        installmentGroupId: 'grp_1',
        installmentNumber: 1,
        totalInstallments: 3,
      },
      {
        id: 't3',
        description: 'Passagem aérea',
        amount: 850.25,
        type: 'expense',
        date: '2026-06-05',
        categoryId: 'cat_transport',
        creditCardId: cardB.id,
        billingMonth: '2026-06',
        status: 'pending',
      },
      // Future installments (2026-07 and 2026-08)
      {
        id: 't4',
        description: 'Notebook 2/3',
        amount: 1000,
        type: 'expense',
        date: '2026-06-10',
        categoryId: 'cat_shopping',
        creditCardId: cardA.id,
        billingMonth: '2026-07',
        status: 'pending',
        installmentGroupId: 'grp_1',
        installmentNumber: 2,
        totalInstallments: 3,
      },
      {
        id: 't5',
        description: 'Notebook 3/3',
        amount: 1000,
        type: 'expense',
        date: '2026-07-10',
        categoryId: 'cat_shopping',
        creditCardId: cardA.id,
        billingMonth: '2026-08',
        status: 'pending',
        installmentGroupId: 'grp_1',
        installmentNumber: 3,
        totalInstallments: 3,
      },
      // Non-card expense (should be ignored)
      {
        id: 't6',
        description: 'Aluguel',
        amount: 2500,
        type: 'expense',
        date: '2026-06-10',
        categoryId: 'cat_housing',
        accountId: 'acc_1',
        status: 'cleared',
      },
      // Income (should be ignored)
      {
        id: 't7',
        description: 'Estorno / Receita',
        amount: 500,
        type: 'income',
        date: '2026-06-10',
        categoryId: 'cat_salary',
        creditCardId: cardA.id,
        billingMonth: '2026-06',
        status: 'cleared',
      },
    ];

    const result = computeCardSpendingTimeline(
      makeBaseState({ creditCards: [cardA, cardB], transactions }),
      { pastMonths: 1, futureMonths: 2, referenceDate: refDate }
    );

    expect(result.hasAnySpending).toBe(true);
    expect(result.points.map((p) => p.month)).toEqual(['2026-05', '2026-06', '2026-07', '2026-08']);

    const may = result.points[0];
    expect(may.isPastMonth).toBe(true);
    expect(may.byCard[cardA.id]).toBe(250.5);
    expect(may.byCard[cardB.id]).toBe(0);
    expect(may.total).toBe(250.5);

    const jun = result.points[1];
    expect(jun.isCurrentMonth).toBe(true);
    expect(jun.byCard[cardA.id]).toBe(1000);
    expect(jun.byCard[cardB.id]).toBe(850.25);
    expect(jun.total).toBe(1850.25);

    const jul = result.points[2];
    expect(jul.isFutureMonth).toBe(true);
    expect(jul.byCard[cardA.id]).toBe(1000);
    expect(jul.byCard[cardB.id]).toBe(0);
    expect(jul.total).toBe(1000);

    const aug = result.points[3];
    expect(aug.byCard[cardA.id]).toBe(1000);
    expect(aug.total).toBe(1000);

    expect(result.currentMonthTotal).toBe(1850.25);
    expect(result.grandTotal).toBe(4100.75);
    expect(result.peakMonth?.month).toBe('2026-06');
    expect(result.peakMonth?.total).toBe(1850.25);
  });

  it('includes active card recurring rules on current and future months without double-counting materialized ones', () => {
    const recurringRules: RecurringRule[] = [
      // Active monthly rule on cardB (closes 12, due 20 -> day 5 bills in same month)
      {
        id: 'rec_netflix',
        description: 'Netflix',
        amount: 55.9,
        type: 'expense',
        categoryId: 'cat_leisure',
        creditCardId: cardB.id,
        frequency: 'monthly',
        dayOfMonth: 5,
        startDate: '2026-01-05',
        active: true,
        isFixed: true,
        amountChanges: [
          {
            id: 'chg_1',
            recurringRuleId: 'rec_netflix',
            amount: 65.9,
            effectiveFrom: '2026-08-01',
          },
        ],
      },
      // Active monthly rule on cardA (closes 24, due 1 -> day 10 of May bills in June, day 10 of June bills in July)
      {
        id: 'rec_icloud',
        description: 'iCloud+',
        amount: 34.9,
        type: 'expense',
        categoryId: 'cat_leisure',
        creditCardId: cardA.id,
        frequency: 'monthly',
        dayOfMonth: 10,
        startDate: '2026-01-10',
        active: true,
        isFixed: true,
      },
      // Inactive rule (should be ignored)
      {
        id: 'rec_paused',
        description: 'Academia pausada',
        amount: 200,
        type: 'expense',
        categoryId: 'cat_health',
        creditCardId: cardA.id,
        frequency: 'monthly',
        dayOfMonth: 10,
        startDate: '2026-01-10',
        active: false,
        isFixed: true,
      },
    ];

    // Netflix for 2026-06 is already materialized as a transaction -> should NOT be double-counted
    const transactions: Transaction[] = [
      {
        id: 'tx_netflix_jun',
        description: 'Netflix',
        amount: 55.9,
        type: 'expense',
        date: '2026-06-05',
        categoryId: 'cat_leisure',
        creditCardId: cardB.id,
        billingMonth: '2026-06',
        recurringRuleId: 'rec_netflix',
        status: 'cleared',
      },
    ];

    const result = computeCardSpendingTimeline(
      makeBaseState({
        creditCards: [cardA, cardB],
        transactions,
        recurringRules,
      }),
      { pastMonths: 1, futureMonths: 2, referenceDate: refDate }
    );

    const [may, jun, jul, aug] = result.points;

    // Past month does not project unmaterialized recurring rules
    expect(may.total).toBe(0);

    // Current month (2026-06): Netflix materialized (55.9) + iCloud projected from May 10 (34.9)
    expect(jun.byCard[cardB.id]).toBe(55.9);
    expect(jun.byCard[cardA.id]).toBe(34.9);
    expect(jun.total).toBe(90.8);

    // Next month (2026-07): Netflix projected (55.9) + iCloud projected from Jun 10 (34.9)
    expect(jul.byCard[cardB.id]).toBe(55.9);
    expect(jul.byCard[cardA.id]).toBe(34.9);
    expect(jul.total).toBe(90.8);

    // 2026-08: Netflix reflects scheduled amountChange (65.9) + iCloud (34.9)
    expect(aug.byCard[cardB.id]).toBe(65.9);
    expect(aug.byCard[cardA.id]).toBe(34.9);
    expect(aug.total).toBe(100.8);
  });

  it('assigns distinct fallback colors when multiple cards share the same default color', () => {
    const dupCard1: CreditCard = { ...cardA, id: 'dup_1', color: '#2B5F8A' };
    const dupCard2: CreditCard = { ...cardB, id: 'dup_2', color: '#2B5F8A' };
    const dupCard3: CreditCard = { ...cardA, id: 'dup_3', name: 'Inter Black', color: '#2b5f8a' };

    const result = computeCardSpendingTimeline(
      makeBaseState({ creditCards: [dupCard1, dupCard2, dupCard3] }),
      { pastMonths: 0, futureMonths: 0, referenceDate: new Date(2026, 5, 15) }
    );

    const colors = result.cards.map((c) => c.color.toUpperCase());
    expect(colors[0]).toBe('#2B5F8A');
    expect(new Set(colors).size).toBe(3);
  });
});
