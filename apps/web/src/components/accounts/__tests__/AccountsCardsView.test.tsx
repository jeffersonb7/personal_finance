// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FinanceProvider, useFinance } from '../../../store/FinanceContext';
import { api } from '../../../services/api';
import { addMonthsToKey, formatMonthLabel, getMonthKey } from '../../../engine/formatters';
import { FinanceState } from '../../../types/finance';
import { AccountsCardsView } from '../AccountsCardsView';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function StateProbe({
  onContext,
}: {
  onContext: (ctx: ReturnType<typeof useFinance>) => void;
}) {
  const ctx = useFinance();
  onContext(ctx);
  return null;
}

const currentMonth = getMonthKey(new Date());
const nextMonth = addMonthsToKey(currentMonth, 1);
const monthPlus2 = addMonthsToKey(currentMonth, 2);

const TEST_STATE: FinanceState = {
  accounts: [
    {
      id: 'acc-1',
      name: 'Conta Inter',
      institution: 'Inter',
      type: 'checking',
      balance: 8500,
      color: '#2B5F8A',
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
      closingDay: 25,
      dueDay: 5,
      color: '#6E6282',
      defaultAccountId: 'acc-1',
    },
  ],
  cardBillPayments: [
    {
      id: 'pay-1',
      creditCardId: 'card-1',
      accountId: 'acc-1',
      billingMonth: currentMonth,
      amount: 2000,
      paidOn: `${currentMonth}-02`,
    },
  ],
  categories: [
    {
      id: 'cat-food',
      name: 'Alimentação',
      type: 'expense',
      bucket: 'essential',
      color: '#1F6E52',
      icon: 'Utensils',
    },
    {
      id: 'cat-shop',
      name: 'Compras',
      type: 'expense',
      bucket: 'lifestyle',
      color: '#2B5F8A',
      icon: 'ShoppingBag',
    },
  ],
  transactions: [
    {
      id: 'tx-current-1',
      description: 'Supermercado Central',
      amount: 2000,
      type: 'expense',
      date: `${currentMonth}-01`,
      categoryId: 'cat-food',
      creditCardId: 'card-1',
      billingMonth: currentMonth,
      status: 'cleared',
    },
    {
      id: 'tx-next-1',
      description: 'Notebook Pro',
      amount: 345.83,
      type: 'expense',
      date: `${currentMonth}-03`,
      categoryId: 'cat-shop',
      creditCardId: 'card-1',
      billingMonth: nextMonth,
      status: 'pending',
      installmentGroupId: 'grp-1',
      installmentNumber: 2,
      totalInstallments: 6,
    },
    {
      id: 'tx-plus2-1',
      description: 'Notebook Pro',
      amount: 345.83,
      type: 'expense',
      date: `${currentMonth}-03`,
      categoryId: 'cat-shop',
      creditCardId: 'card-1',
      billingMonth: monthPlus2,
      status: 'pending',
      installmentGroupId: 'grp-1',
      installmentNumber: 3,
      totalInstallments: 6,
    },
  ],
  recurringRules: [],
  goals: [],
  safetyThreshold: 1000,
};

describe('AccountsCardsView — FV-029 Detalhamento da fatura e carrossel', () => {
  let container: HTMLDivElement;
  let root: Root;
  let latestCtx: ReturnType<typeof useFinance> | null = null;

  beforeEach(async () => {
    vi.spyOn(api, 'me').mockRejectedValue(new Error('offline'));
    localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    latestCtx = null;

    await act(async () => {
      root.render(
        <FinanceProvider>
          <StateProbe
            onContext={(ctx) => {
              latestCtx = ctx;
            }}
          />
          <AccountsCardsView />
        </FinanceProvider>
      );
    });

    act(() => {
      latestCtx!.importJSON(JSON.stringify(TEST_STATE));
    });
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  it('renders full BRL amounts (not compact) and allows selecting a paid bill to view its details', () => {
    // Current month is R$ 2.000,00 and already paid
    const atualChip = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Atual')
    );
    expect(atualChip).toBeTruthy();
    expect(atualChip?.disabled).toBe(false);
    expect(atualChip?.textContent).toContain('2.000,00');
    expect(atualChip?.textContent).not.toContain('mil');

    // Select paid current bill chip
    act(() => {
      atualChip!.click();
    });

    // "Ver detalhamento da fatura" button is visible even for a paid bill
    const detailBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Ver detalhamento da fatura')
    );
    expect(detailBtn).toBeTruthy();

    // Open modal
    act(() => {
      detailBtn!.click();
    });

    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog).toBeTruthy();
    expect(dialog?.textContent).toContain('Nubank Ultravioleta');
    expect(dialog?.textContent).toContain('Supermercado Central');
    expect(dialog?.textContent).toContain('Alimentação');
    expect(dialog?.textContent).toContain('Pagamentos registrados nesta fatura');
    expect(dialog?.textContent).toContain('Conta Inter');
  });

  it('synchronizes "Ver detalhamento da fatura" when changing the month in the Fatura selector', () => {
    const nextMonthLabel = formatMonthLabel(nextMonth);
    const nextChip = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(nextMonthLabel)
    );
    expect(nextChip).toBeTruthy();

    act(() => {
      nextChip!.click();
    });

    // Switch month via <select> to monthPlus2
    const select = container.querySelector('#pay-month-card-1') as HTMLSelectElement | null;
    expect(select).toBeTruthy();
    expect(select?.value).toBe(nextMonth);

    act(() => {
      const nativeSetter = Object.getOwnPropertyDescriptor(
        HTMLSelectElement.prototype,
        'value'
      )?.set;
      nativeSetter?.call(select, monthPlus2);
      select!.dispatchEvent(new Event('change', { bubbles: true }));
    });

    const detailBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Ver detalhamento da fatura')
    );
    expect(detailBtn).toBeTruthy();

    act(() => {
      detailBtn!.click();
    });

    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog).toBeTruthy();
    expect(dialog?.textContent).toContain('Notebook Pro');
    expect(dialog?.textContent).toContain('3/6');
    expect(dialog?.textContent).toContain('Compras');

    // Navigate to next month (empty) inside modal
    const monthPlus3Label = formatMonthLabel(addMonthsToKey(monthPlus2, 1));
    const nextModalBtn = Array.from(dialog!.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(monthPlus3Label)
    );
    expect(nextModalBtn).toBeTruthy();

    act(() => {
      nextModalBtn!.click();
    });

    expect(dialog?.textContent).toContain('Nenhum gasto registrado nesta fatura.');
  });
});
