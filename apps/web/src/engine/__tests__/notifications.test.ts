import { describe, expect, it } from 'vitest';
import { FinanceState } from '../../types/finance';
import { generateNotifications } from '../notifications';

function baseState(overrides: Partial<FinanceState> = {}): FinanceState {
  return {
    accounts: [
      {
        id: 'acc-1',
        name: 'Conta Corrente',
        institution: 'Banco',
        type: 'checking',
        balance: 10000,
        color: '#1F6E52',
        includeInLiquidity: true,
      },
    ],
    creditCards: [],
    categories: [
      {
        id: 'cat-food',
        name: 'Alimentação',
        type: 'expense',
        bucket: 'essential',
        color: '#A37B4E',
        icon: 'utensils',
        monthlyBudget: 1000,
      },
      {
        id: 'cat-leisure',
        name: 'Lazer',
        type: 'expense',
        bucket: 'lifestyle',
        color: '#6E6282',
        icon: 'sparkles',
        monthlyBudget: 500,
      },
    ],
    transactions: [],
    recurringRules: [],
    goals: [],
    safetyThreshold: 2000,
    ...overrides,
  };
}

describe('generateNotifications', () => {
  const refDate = new Date(2026, 11, 10); // 2026-12-10

  it('returns empty list when finances are healthy and nothing is due soon', () => {
    const state = baseState();
    expect(generateNotifications(state, refDate)).toEqual([]);
  });

  it('flags overdue and upcoming pending expense transactions (D-3..D-0)', () => {
    const state = baseState({
      transactions: [
        {
          id: 'tx-overdue',
          description: 'Internet',
          amount: 120,
          type: 'expense',
          date: '2026-12-08',
          categoryId: 'cat-food',
          accountId: 'acc-1',
          status: 'pending',
        },
        {
          id: 'tx-today',
          description: 'Luz',
          amount: 210,
          type: 'expense',
          date: '2026-12-10',
          categoryId: 'cat-food',
          accountId: 'acc-1',
          status: 'pending',
        },
        {
          id: 'tx-3d',
          description: 'Água',
          amount: 90,
          type: 'expense',
          date: '2026-12-13',
          categoryId: 'cat-food',
          accountId: 'acc-1',
          status: 'pending',
        },
        {
          id: 'tx-far',
          description: 'Seguro',
          amount: 300,
          type: 'expense',
          date: '2026-12-20',
          categoryId: 'cat-food',
          accountId: 'acc-1',
          status: 'pending',
        },
      ],
    });

    const list = generateNotifications(state, refDate);
    expect(list.map((n) => n.id)).toEqual([
      'tx-overdue-tx-overdue',
      'tx-due-tx-today-2026-12-10',
      'tx-due-tx-3d-2026-12-13',
    ]);
    expect(list[0].severity).toBe('danger');
    expect(list[1].severity).toBe('warning');
    expect(list[2].severity).toBe('info');
  });

  it('flags upcoming recurring rules unless already materialized in the month', () => {
    const state = baseState({
      recurringRules: [
        {
          id: 'rec-rent',
          description: 'Aluguel',
          amount: 2200,
          type: 'expense',
          categoryId: 'cat-food',
          accountId: 'acc-1',
          frequency: 'monthly',
          dayOfMonth: 12,
          startDate: '2026-01-01',
          active: true,
          isFixed: true,
        },
        {
          id: 'rec-gym',
          description: 'Academia',
          amount: 150,
          type: 'expense',
          categoryId: 'cat-leisure',
          accountId: 'acc-1',
          frequency: 'monthly',
          dayOfMonth: 11,
          startDate: '2026-01-01',
          active: true,
          isFixed: true,
        },
      ],
      transactions: [
        {
          id: 'tx-gym-dec',
          description: 'Academia',
          amount: 150,
          type: 'expense',
          date: '2026-12-11',
          categoryId: 'cat-leisure',
          accountId: 'acc-1',
          status: 'cleared',
          recurringRuleId: 'rec-gym',
        },
      ],
    });

    const list = generateNotifications(state, refDate);
    const recIds = list.filter((n) => n.category === 'recurring').map((n) => n.id);
    expect(recIds).toEqual(['rec-due-rec-rent-2026-12-12']);
  });

  it('flags credit card invoice due and closing dates within 3 days', () => {
    const state = baseState({
      creditCards: [
        {
          id: 'card-1',
          name: 'Nubank',
          institution: 'Nu',
          brand: 'Mastercard',
          limit: 5000,
          closingDay: 11,
          dueDay: 18,
          color: '#7C3AED',
          defaultAccountId: 'acc-1',
        },
        {
          id: 'card-2',
          name: 'Itaú',
          institution: 'Itaú',
          brand: 'Visa',
          limit: 5000,
          closingDay: 25,
          dueDay: 10,
          color: '#EA580C',
          defaultAccountId: 'acc-1',
        },
      ],
      transactions: [
        {
          id: 'tx-c1',
          description: 'Supermercado',
          amount: 400,
          type: 'expense',
          date: '2026-12-05',
          categoryId: 'cat-food',
          creditCardId: 'card-1',
          billingMonth: '2026-12',
          status: 'cleared',
        },
        {
          id: 'tx-c2',
          description: 'Viagem',
          amount: 700,
          type: 'expense',
          date: '2026-11-20',
          categoryId: 'cat-leisure',
          creditCardId: 'card-2',
          billingMonth: '2026-12',
          status: 'cleared',
        },
      ],
    });

    const list = generateNotifications(state, refDate);
    const cardNotifs = list.filter((n) => n.category === 'card');
    expect(cardNotifs.map((n) => n.id)).toEqual([
      'card-due-card-2-2026-12',
      'card-closing-card-1-2026-12',
    ]);
    expect(cardNotifs[0].severity).toBe('danger');
    expect(cardNotifs[1].severity).toBe('info');
  });

  it('flags budgets at >= 80% as warning and > 100% as danger', () => {
    const state = baseState({
      transactions: [
        {
          id: 'tx-b1',
          description: 'Mercado',
          amount: 850,
          type: 'expense',
          date: '2026-12-03',
          categoryId: 'cat-food',
          accountId: 'acc-1',
          status: 'cleared',
        },
        {
          id: 'tx-b2',
          description: 'Show',
          amount: 600,
          type: 'expense',
          date: '2026-12-04',
          categoryId: 'cat-leisure',
          accountId: 'acc-1',
          status: 'cleared',
        },
      ],
    });

    const list = generateNotifications(state, refDate);
    const budgetNotifs = list.filter((n) => n.category === 'budget');
    expect(budgetNotifs.map((n) => n.id)).toEqual([
      'budget-over-cat-leisure-2026-12',
      'budget-warn-cat-food-2026-12',
    ]);
    expect(budgetNotifs[0].severity).toBe('danger');
    expect(budgetNotifs[1].severity).toBe('warning');
  });

  it('flags liquidity alerts when 30-day projection drops below safety threshold or negative', () => {
    const state = baseState({
      accounts: [
        {
          id: 'acc-1',
          name: 'Conta Corrente',
          institution: 'Banco',
          type: 'checking',
          balance: 1500,
          color: '#1F6E52',
          includeInLiquidity: true,
        },
      ],
      safetyThreshold: 2000,
      transactions: [
        {
          id: 'tx-big',
          description: 'Despesa grande',
          amount: 2000,
          type: 'expense',
          date: '2026-12-18',
          categoryId: 'cat-food',
          accountId: 'acc-1',
          status: 'pending',
        },
      ],
    });

    const list = generateNotifications(state, refDate);
    const liq = list.find((n) => n.category === 'liquidity');
    expect(liq).toBeDefined();
    expect(liq?.severity).toBe('danger');
    expect(liq?.title).toBe('Risco de saldo negativo');
  });
});
