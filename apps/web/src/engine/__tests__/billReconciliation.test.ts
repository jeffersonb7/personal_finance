import { describe, expect, it } from 'vitest';
import { FinanceState, Transaction } from '../../types/finance';
import {
  computePaymentReconciliationPlan,
  detectPaidBillDivergences,
  getCardPaidBillDivergences,
} from '../billReconciliation';

function makeBaseState(overrides: Partial<FinanceState> = {}): FinanceState {
  return {
    accounts: [
      {
        id: 'acc-1',
        name: 'Conta Itaú',
        institution: 'Itaú',
        type: 'checking',
        balance: 4000,
        color: '#FF7A00',
        includeInLiquidity: true,
      },
    ],
    creditCards: [
      {
        id: 'card-1',
        name: 'Nubank Ultravioleta',
        institution: 'Nubank',
        brand: 'Mastercard',
        limit: 10000,
        closingDay: 24,
        dueDay: 1,
        color: '#820AD1',
        defaultAccountId: 'acc-1',
      },
    ],
    categories: [],
    transactions: [
      {
        id: 'tx-1',
        description: 'Supermercado',
        amount: 1000,
        type: 'expense',
        date: '2026-11-10',
        categoryId: 'cat-1',
        creditCardId: 'card-1',
        billingMonth: '2026-12',
        status: 'cleared',
      },
    ],
    cardBillPayments: [
      {
        id: 'cbp-1',
        creditCardId: 'card-1',
        accountId: 'acc-1',
        billingMonth: '2026-12',
        amount: 1000,
        paidOn: '2026-12-01',
      },
    ],
    recurringRules: [],
    goals: [],
    safetyThreshold: 1000,
    ...overrides,
  };
}

describe('billReconciliation (FV-027)', () => {
  it('detects positive delta when a transaction in an already-paid bill increases', () => {
    const prevState = makeBaseState();
    const nextTransactions: Transaction[] = [
      { ...prevState.transactions[0], amount: 1250 },
    ];

    const divergences = detectPaidBillDivergences(prevState, nextTransactions);
    expect(divergences).toHaveLength(1);
    expect(divergences[0]).toMatchObject({
      creditCardId: 'card-1',
      cardName: 'Nubank Ultravioleta',
      billingMonth: '2026-12',
      previousTotal: 1000,
      newTotal: 1250,
      paidAmount: 1000,
      delta: 250,
      accountId: 'acc-1',
      accountName: 'Conta Itaú',
      primaryPaymentId: 'cbp-1',
    });

    const plan = computePaymentReconciliationPlan(
      prevState.cardBillPayments,
      'card-1',
      '2026-12',
      1250
    );
    expect(plan).toEqual([
      {
        type: 'update',
        paymentId: 'cbp-1',
        accountId: 'acc-1',
        previousAmount: 1000,
        newAmount: 1250,
      },
    ]);
  });

  it('detects negative delta when a transaction in an already-paid bill decreases', () => {
    const prevState = makeBaseState();
    const nextTransactions: Transaction[] = [
      { ...prevState.transactions[0], amount: 750 },
    ];

    const divergences = detectPaidBillDivergences(prevState, nextTransactions);
    expect(divergences).toHaveLength(1);
    expect(divergences[0].delta).toBe(-250);
    expect(divergences[0].newTotal).toBe(750);

    const plan = computePaymentReconciliationPlan(
      prevState.cardBillPayments,
      'card-1',
      '2026-12',
      750
    );
    expect(plan).toEqual([
      {
        type: 'update',
        paymentId: 'cbp-1',
        accountId: 'acc-1',
        previousAmount: 1000,
        newAmount: 750,
      },
    ]);
  });

  it('deletes payment and refunds full amount when bill total drops to zero', () => {
    const prevState = makeBaseState();
    const nextTransactions: Transaction[] = [];

    const divergences = detectPaidBillDivergences(prevState, nextTransactions);
    expect(divergences).toHaveLength(1);
    expect(divergences[0].newTotal).toBe(0);
    expect(divergences[0].delta).toBe(-1000);

    const plan = computePaymentReconciliationPlan(
      prevState.cardBillPayments,
      'card-1',
      '2026-12',
      0
    );
    expect(plan).toEqual([
      {
        type: 'delete',
        paymentId: 'cbp-1',
        accountId: 'acc-1',
        previousAmount: 1000,
      },
    ]);
  });

  it('only proposes adjustments for already-paid bills during multi-month installment edits', () => {
    const prevState = makeBaseState({
      transactions: [
        {
          id: 'inst-1',
          description: 'Notebook',
          amount: 500,
          type: 'expense',
          date: '2026-11-10',
          categoryId: 'cat-1',
          creditCardId: 'card-1',
          billingMonth: '2026-12',
          status: 'cleared',
          installmentGroupId: 'grp-1',
          installmentNumber: 1,
          totalInstallments: 3,
        },
        {
          id: 'inst-2',
          description: 'Notebook',
          amount: 500,
          type: 'expense',
          date: '2026-11-10',
          categoryId: 'cat-1',
          creditCardId: 'card-1',
          billingMonth: '2027-01',
          status: 'pending',
          installmentGroupId: 'grp-1',
          installmentNumber: 2,
          totalInstallments: 3,
        },
        {
          id: 'inst-3',
          description: 'Notebook',
          amount: 500,
          type: 'expense',
          date: '2026-11-10',
          categoryId: 'cat-1',
          creditCardId: 'card-1',
          billingMonth: '2027-02',
          status: 'pending',
          installmentGroupId: 'grp-1',
          installmentNumber: 3,
          totalInstallments: 3,
        },
      ],
      cardBillPayments: [
        {
          id: 'cbp-dec',
          creditCardId: 'card-1',
          accountId: 'acc-1',
          billingMonth: '2026-12',
          amount: 500,
          paidOn: '2026-12-01',
        },
      ],
    });

    // Deleting the entire installment group removes all 3 months,
    // but only 2026-12 was already paid.
    const divergences = detectPaidBillDivergences(prevState, []);
    expect(divergences).toHaveLength(1);
    expect(divergences[0].billingMonth).toBe('2026-12');
    expect(divergences[0].delta).toBe(-500);
  });

  it('surfaces lingering divergences for later reconciliation when user keeps current payment', () => {
    const stateAfterDismiss = makeBaseState({
      transactions: [
        {
          id: 'tx-1',
          description: 'Supermercado',
          amount: 800,
          type: 'expense',
          date: '2026-11-10',
          categoryId: 'cat-1',
          creditCardId: 'card-1',
          billingMonth: '2026-12',
          status: 'cleared',
        },
      ],
      // Payment remained 1000 after user chose "Manter pagamento atual"
    });

    const cardDivergences = getCardPaidBillDivergences(stateAfterDismiss, 'card-1');
    expect(cardDivergences).toHaveLength(1);
    expect(cardDivergences[0].paidAmount).toBe(1000);
    expect(cardDivergences[0].newTotal).toBe(800);
    expect(cardDivergences[0].delta).toBe(-200);
  });

  it('handles multi-payment reduction cleanly across multiple payment records', () => {
    const payments = [
      {
        id: 'cbp-2',
        creditCardId: 'card-1',
        accountId: 'acc-1',
        billingMonth: '2026-12',
        amount: 300,
        paidOn: '2026-12-05',
      },
      {
        id: 'cbp-1',
        creditCardId: 'card-1',
        accountId: 'acc-1',
        billingMonth: '2026-12',
        amount: 700,
        paidOn: '2026-12-01',
      },
    ];

    // Reducing total from 1000 to 550 refunds 450: deletes cbp-2 (300) and reduces cbp-1 from 700 to 550
    const plan = computePaymentReconciliationPlan(payments, 'card-1', '2026-12', 550);
    expect(plan).toEqual([
      { type: 'delete', paymentId: 'cbp-2', accountId: 'acc-1', previousAmount: 300 },
      {
        type: 'update',
        paymentId: 'cbp-1',
        accountId: 'acc-1',
        previousAmount: 700,
        newAmount: 550,
      },
    ]);
  });
});
