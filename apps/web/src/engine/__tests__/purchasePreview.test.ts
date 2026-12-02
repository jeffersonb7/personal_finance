import { describe, expect, it } from 'vitest';
import { createSeedState } from '../../data/seed';
import { simulatePurchaseProjection, splitInstallmentAmounts } from '../projections';
import { FinanceState } from '../../types/finance';

function buildMinimalState(): FinanceState {
  return {
    accounts: [
      {
        id: 'acc_checking',
        name: 'Conta Corrente',
        institution: 'Itaú',
        type: 'checking',
        balance: 6000,
        color: '#2B5F8A',
        includeInLiquidity: true,
      },
    ],
    creditCards: [
      {
        id: 'card_nu',
        name: 'Nubank Ultravioleta',
        institution: 'Nubank',
        brand: 'Mastercard',
        limit: 5000,
        closingDay: 24,
        dueDay: 1,
        color: '#6E6282',
        defaultAccountId: 'acc_checking',
      },
    ],
    categories: [],
    transactions: [
      {
        id: 'tx_existing_card',
        description: 'Compra existente',
        amount: 1000,
        type: 'expense',
        date: '2026-05-25',
        categoryId: 'cat_1',
        creditCardId: 'card_nu',
        billingMonth: '2026-07',
        status: 'cleared',
      },
    ],
    recurringRules: [
      {
        id: 'rec_sal',
        description: 'Salário',
        amount: 5000,
        type: 'income',
        categoryId: 'cat_inc',
        accountId: 'acc_checking',
        frequency: 'monthly',
        dayOfMonth: 5,
        startDate: '2025-01-01',
        active: true,
        isFixed: true,
      },
      {
        id: 'rec_rent',
        description: 'Aluguel',
        amount: 4000,
        type: 'expense',
        categoryId: 'cat_exp',
        accountId: 'acc_checking',
        frequency: 'monthly',
        dayOfMonth: 10,
        startDate: '2025-01-01',
        active: true,
        isFixed: true,
      },
    ],
    goals: [],
    safetyThreshold: 3000,
  };
}

describe('FV-021 Ephemeral Purchase Preview Engine', () => {
  it('splits installment cents placing remainder on the first installment', () => {
    expect(splitInstallmentAmounts(1000, 3)).toEqual([333.34, 333.33, 333.33]);
    expect(splitInstallmentAmounts(100, 1)).toEqual([100]);
  });

  it('simulates a cash account purchase and flags negative balance & safety threshold alerts', () => {
    const state = buildMinimalState();
    const refDate = new Date(2026, 4, 10); // 2026-05-10

    const result = simulatePurchaseProjection(
      state,
      {
        description: 'Notebook Pro',
        amount: 7000,
        purchaseDate: '2026-05-10',
        paymentMethod: 'account',
        accountId: 'acc_checking',
        installments: 1,
        months: 6,
      },
      refDate
    );

    expect(result.points).toHaveLength(6);
    expect(result.creditCardImpact).toBeNull();
    expect(result.points[0].month).toBe('2026-05');
    expect(result.points[0].baselineBalance).toBe(6000);
    expect(result.points[0].simulatedBalance).toBe(-1000);
    expect(result.points[0].delta).toBe(-7000);
    expect(result.points[0].isNegative).toBe(true);
    expect(result.points[0].isBelowSafetyThreshold).toBe(true);

    expect(result.goesNegative).toBe(true);
    expect(result.belowSafetyThreshold).toBe(true);
    expect(result.firstNegativeMonth).toBe('2026-05');
    expect(result.minSimulatedBalance).toBe(-1000);
    expect(result.finalDelta).toBe(-7000);
    expect(result.status).toBe('danger');
  });

  it('simulates credit card installments respecting closingDay, dueDay, invoices, and limit', () => {
    const state = buildMinimalState();
    const refDate = new Date(2026, 4, 10); // 2026-05-10

    // Card closes day 24, due day 1 -> purchase on 2026-05-24 starts on 2026-07 invoice
    const result = simulatePurchaseProjection(
      state,
      {
        description: 'Monitor 4K',
        amount: 1000,
        purchaseDate: '2026-05-24',
        paymentMethod: 'credit_card',
        creditCardId: 'card_nu',
        installments: 3,
        months: 6,
      },
      refDate
    );

    expect(result.firstBillingMonth).toBe('2026-07');
    expect(result.creditCardImpact).not.toBeNull();
    const impact = result.creditCardImpact!;

    expect(impact.usedLimitBefore).toBe(1000);
    expect(impact.usedLimitAfter).toBe(2000);
    expect(impact.availableLimitBefore).toBe(4000);
    expect(impact.availableLimitAfter).toBe(3000);
    expect(impact.exceedsLimit).toBe(false);

    expect(impact.installments.map((i) => i.amount)).toEqual([333.34, 333.33, 333.33]);
    expect(impact.installments.map((i) => i.billingMonth)).toEqual(['2026-07', '2026-08', '2026-09']);
    expect(impact.installments[0].baselineInvoice).toBe(1000);
    expect(impact.installments[0].simulatedInvoice).toBe(1333.34);

    const jul = result.points.find((p) => p.month === '2026-07')!;
    expect(jul.monthlyPurchaseImpact).toBe(333.34);
    expect(jul.baselineCardBill).toBe(1000);
    expect(jul.simulatedCardBill).toBe(1333.34);
    expect(result.finalDelta).toBe(-1000);
  });

  it('never mutates the original FinanceState', () => {
    const seed = createSeedState();
    const snapshotBefore = JSON.stringify(seed);

    simulatePurchaseProjection(
      seed,
      {
        description: 'Viagem Europa',
        amount: 12000,
        purchaseDate: '2026-05-15',
        paymentMethod: 'credit_card',
        creditCardId: seed.creditCards[0].id,
        installments: 10,
        months: 12,
      },
      new Date(2026, 4, 15)
    );

    expect(JSON.stringify(seed)).toBe(snapshotBefore);
  });

  it('validates invalid amount, invalid installments, and non-existent account or card', () => {
    const state = buildMinimalState();

    expect(() =>
      simulatePurchaseProjection(state, {
        description: 'Inválido',
        amount: 0,
        purchaseDate: '2026-05-10',
        paymentMethod: 'account',
        accountId: 'acc_checking',
        installments: 1,
        months: 6,
      })
    ).toThrow();

    expect(() =>
      simulatePurchaseProjection(state, {
        description: 'Inválido',
        amount: 500,
        purchaseDate: '2026-05-10',
        paymentMethod: 'credit_card',
        creditCardId: 'card_nu',
        installments: 0,
        months: 6,
      })
    ).toThrow();

    expect(() =>
      simulatePurchaseProjection(state, {
        description: 'Inválido',
        amount: 500,
        purchaseDate: '2026-05-10',
        paymentMethod: 'account',
        accountId: 'non_existent',
        installments: 1,
        months: 6,
      })
    ).toThrow();

    expect(() =>
      simulatePurchaseProjection(state, {
        description: 'Inválido',
        amount: 500,
        purchaseDate: '2026-05-10',
        paymentMethod: 'credit_card',
        creditCardId: 'non_existent',
        installments: 3,
        months: 6,
      })
    ).toThrow();
  });
});
