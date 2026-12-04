import { describe, expect, it } from 'vitest';
import { Transaction } from '../../types/finance';
import {
  buildInstallmentGroups,
  cleanInstallmentDescription,
  computeInstallmentPortfolioSummary,
  matchesSourceFilter,
} from '../installments';

function makeTx(overrides: Partial<Transaction>): Transaction {
  return {
    id: 'tx_1',
    description: 'Compra teste',
    amount: 100,
    type: 'expense',
    date: '2026-05-10',
    categoryId: 'cat_shopping',
    status: 'cleared',
    ...overrides,
  };
}

describe('matchesSourceFilter', () => {
  const bankTx = makeTx({ id: 't1', accountId: 'acc_itau' });
  const transferTx = makeTx({
    id: 't2',
    type: 'transfer',
    accountId: 'acc_itau',
    toAccountId: 'acc_reserva',
  });
  const cardTx = makeTx({ id: 't3', creditCardId: 'cc_xp', billingMonth: '2026-06' });

  it('matches all when filter is "all"', () => {
    expect(matchesSourceFilter(bankTx, 'all')).toBe(true);
    expect(matchesSourceFilter(transferTx, 'all')).toBe(true);
    expect(matchesSourceFilter(cardTx, 'all')).toBe(true);
  });

  it('filters only accounts when "all_accounts"', () => {
    expect(matchesSourceFilter(bankTx, 'all_accounts')).toBe(true);
    expect(matchesSourceFilter(transferTx, 'all_accounts')).toBe(true);
    expect(matchesSourceFilter(cardTx, 'all_accounts')).toBe(false);
  });

  it('filters only credit cards when "all_cards"', () => {
    expect(matchesSourceFilter(bankTx, 'all_cards')).toBe(false);
    expect(matchesSourceFilter(transferTx, 'all_cards')).toBe(false);
    expect(matchesSourceFilter(cardTx, 'all_cards')).toBe(true);
  });

  it('filters specific account including transfer destination (toAccountId)', () => {
    expect(matchesSourceFilter(bankTx, 'acc:acc_itau')).toBe(true);
    expect(matchesSourceFilter(bankTx, 'acc:acc_reserva')).toBe(false);
    expect(matchesSourceFilter(transferTx, 'acc:acc_reserva')).toBe(true);
    expect(matchesSourceFilter(cardTx, 'acc:acc_itau')).toBe(false);
  });

  it('filters specific credit card', () => {
    expect(matchesSourceFilter(cardTx, 'card:cc_xp')).toBe(true);
    expect(matchesSourceFilter(cardTx, 'card:cc_nubank')).toBe(false);
    expect(matchesSourceFilter(bankTx, 'card:cc_xp')).toBe(false);
  });
});

describe('cleanInstallmentDescription', () => {
  it('strips trailing installment counters while preserving normal parenthetical notes', () => {
    expect(cleanInstallmentDescription('Notebook Dell (1/12)')).toBe('Notebook Dell');
    expect(cleanInstallmentDescription('Passagem LATAM 2/4')).toBe('Passagem LATAM');
    expect(cleanInstallmentDescription('Monitor 4K Dell (Parcelado)')).toBe(
      'Monitor 4K Dell (Parcelado)'
    );
  });
});

describe('buildInstallmentGroups & computeInstallmentPortfolioSummary', () => {
  it('groups installments deterministically, orders them 1..N, and calculates paid/remaining totals', () => {
    const txs: Transaction[] = [
      // Unrelated single transaction (must be ignored)
      makeTx({ id: 'single', description: 'Café', amount: 18, accountId: 'acc_itau' }),
      // Group A: 3x with 1 cleared and 2 pending (out-of-order input)
      makeTx({
        id: 'a3',
        description: 'Notebook (3/3)',
        amount: 333.33,
        date: '2026-04-15',
        creditCardId: 'cc_xp',
        billingMonth: '2026-07',
        status: 'pending',
        installmentGroupId: 'grp_a',
        installmentNumber: 3,
        totalInstallments: 3,
      }),
      makeTx({
        id: 'a1',
        description: 'Notebook (1/3)',
        amount: 333.34,
        date: '2026-04-15',
        creditCardId: 'cc_xp',
        billingMonth: '2026-05',
        status: 'cleared',
        installmentGroupId: 'grp_a',
        installmentNumber: 1,
        totalInstallments: 3,
      }),
      makeTx({
        id: 'a2',
        description: 'Notebook (2/3)',
        amount: 333.33,
        date: '2026-04-15',
        creditCardId: 'cc_xp',
        billingMonth: '2026-06',
        status: 'pending',
        installmentGroupId: 'grp_a',
        installmentNumber: 2,
        totalInstallments: 3,
      }),
      // Group B: 2x already completed
      makeTx({
        id: 'b1',
        description: 'Fone Bluetooth',
        amount: 150,
        date: '2026-02-10',
        creditCardId: 'cc_nubank',
        billingMonth: '2026-03',
        status: 'cleared',
        installmentGroupId: 'grp_b',
        installmentNumber: 1,
        totalInstallments: 2,
      }),
      makeTx({
        id: 'b2',
        description: 'Fone Bluetooth',
        amount: 150,
        date: '2026-02-10',
        creditCardId: 'cc_nubank',
        billingMonth: '2026-04',
        status: 'cleared',
        installmentGroupId: 'grp_b',
        installmentNumber: 2,
        totalInstallments: 2,
      }),
    ];

    const groups = buildInstallmentGroups(txs);
    expect(groups).toHaveLength(2);

    // Active group comes first
    const notebook = groups[0];
    expect(notebook.groupId).toBe('grp_a');
    expect(notebook.description).toBe('Notebook');
    expect(notebook.totalInstallments).toBe(3);
    expect(notebook.paidCount).toBe(1);
    expect(notebook.remainingCount).toBe(2);
    expect(notebook.totalAmount).toBe(1000);
    expect(notebook.paidAmount).toBe(333.34);
    expect(notebook.remainingAmount).toBe(666.66);
    expect(notebook.installmentAmount).toBe(333.33);
    expect(notebook.startMonth).toBe('2026-05');
    expect(notebook.endMonth).toBe('2026-07');
    expect(notebook.nextDueMonth).toBe('2026-06');
    expect(notebook.isCompleted).toBe(false);
    expect(notebook.installments.map((i) => i.installmentNumber)).toEqual([1, 2, 3]);

    // Completed group comes second
    const fone = groups[1];
    expect(fone.groupId).toBe('grp_b');
    expect(fone.isCompleted).toBe(true);
    expect(fone.remainingAmount).toBe(0);
    expect(fone.paidCount).toBe(2);

    const summary = computeInstallmentPortfolioSummary(groups);
    expect(summary).toEqual({
      activeGroupCount: 1,
      completedGroupCount: 1,
      totalCommittedRemaining: 666.66,
      monthlyCommitment: 333.33,
    });
  });

  it('returns empty list when there are no installment transactions', () => {
    const groups = buildInstallmentGroups([makeTx({ id: 'x' })]);
    expect(groups).toEqual([]);
    expect(computeInstallmentPortfolioSummary(groups)).toEqual({
      activeGroupCount: 0,
      completedGroupCount: 0,
      totalCommittedRemaining: 0,
      monthlyCommitment: 0,
    });
  });
});
