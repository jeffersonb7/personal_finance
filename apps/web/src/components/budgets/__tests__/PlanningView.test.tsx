// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FinanceProvider, useFinance } from '../../../store/FinanceContext';
import { api } from '../../../services/api';
import { FinanceState } from '../../../types/finance';
import { PlanningView } from '../PlanningView';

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

const TEST_STATE: FinanceState = {
  accounts: [
    {
      id: 'acc-1',
      name: 'Conta Inter',
      institution: 'Inter',
      type: 'checking',
      balance: 5000,
      color: '#2B5F8A',
      includeInLiquidity: true,
    },
    {
      id: 'acc-2',
      name: 'Conta Nubank',
      institution: 'Nubank',
      type: 'checking',
      balance: 2000,
      color: '#6E6282',
      includeInLiquidity: true,
    },
  ],
  creditCards: [
    {
      id: 'card-1',
      name: 'Nubank Roxinho',
      institution: 'Nubank',
      brand: 'Mastercard',
      limit: 4000,
      closingDay: 25,
      dueDay: 5,
      color: '#6E6282',
      defaultAccountId: 'acc-1',
    },
  ],
  cardBillPayments: [],
  categories: [
    {
      id: 'cat-moradia',
      name: 'Moradia',
      type: 'expense',
      bucket: 'essential',
      monthlyBudget: 2500,
      color: '#475569',
      icon: 'Home',
    },
    {
      id: 'cat-salario',
      name: 'Salário',
      type: 'income',
      bucket: 'income',
      color: '#2D6A54',
      icon: 'Wallet',
    },
  ],
  transactions: [],
  recurringRules: [
    {
      id: 'rec-1',
      description: 'Internet Fibra',
      amount: 150,
      type: 'expense',
      categoryId: 'cat-moradia',
      accountId: 'acc-1',
      frequency: 'monthly',
      dayOfMonth: 10,
      startDate: '2026-01-01',
      active: true,
      isFixed: true,
    },
  ],
  goals: [],
  safetyThreshold: 1000,
};

describe('PlanningView — FV-028 Recurring edit & materialize confirmation', () => {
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
          <PlanningView />
        </FinanceProvider>
      );
    });

    act(() => {
      latestCtx!.importJSON(JSON.stringify(TEST_STATE));
    });

    // Switch to Recorrências tab
    const recTabBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.startsWith('Recorrências')
    );
    if (!recTabBtn) throw new Error('Expected Recorrências tab button');
    act(() => {
      recTabBtn.click();
    });
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  const setNativeValue = (
    el: HTMLInputElement | HTMLSelectElement,
    value: string
  ) => {
    const proto =
      el instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    setter?.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };

  it('renders account/card source selector in the create recurring rule form', () => {
    const sourceSelect = container.querySelector('#rec-source') as HTMLSelectElement | null;
    expect(sourceSelect).not.toBeNull();
    const options = Array.from(sourceSelect!.querySelectorAll('option')).map((o) => o.value);
    expect(options).toContain('acc-1');
    expect(options).toContain('card-1');
  });

  it('edits an existing recurring rule via modal and switches source to credit card', async () => {
    const editBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.getAttribute('title') === 'Editar dados da recorrência'
    );
    expect(editBtn).toBeDefined();

    act(() => {
      editBtn!.click();
    });

    const modalTitle = container.querySelector('#edit-recurring-modal-title');
    expect(modalTitle?.textContent).toContain('Editar recorrência');

    const descInput = container.querySelector('#edit-rec-desc') as HTMLInputElement;
    const amountInput = container.querySelector('#edit-rec-amount') as HTMLInputElement;
    const sourceSelect = container.querySelector('#edit-rec-source') as HTMLSelectElement;

    act(() => {
      setNativeValue(descInput, 'Recorrência Editada FV-028');
      setNativeValue(amountInput, '987.65');
      setNativeValue(sourceSelect, 'card-1');
    });

    const saveBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Salvar alterações')
    );
    expect(saveBtn).toBeDefined();

    await act(async () => {
      saveBtn!.click();
    });

    expect(container.querySelector('#edit-recurring-modal-title')).toBeNull();
    const updated = latestCtx?.state.recurringRules.find((r) => r.id === 'rec-1');
    expect(updated?.description).toBe('Recorrência Editada FV-028');
    expect(updated?.amount).toBe(987.65);
    expect(updated?.creditCardId).toBe('card-1');
    expect(updated?.accountId).toBeUndefined();
  });

  it('opens confirmation modal on "Lançar no mês" and sends custom overrides to Extrato', async () => {
    const materializeBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Lançar no mês'
    );
    expect(materializeBtn).toBeDefined();

    act(() => {
      materializeBtn!.click();
    });

    const modalTitle = container.querySelector('#materialize-modal-title');
    expect(modalTitle?.textContent).toContain('Confirmar lançamento no extrato');

    const descInput = container.querySelector('#mat-desc') as HTMLInputElement;
    const amountInput = container.querySelector('#mat-amount') as HTMLInputElement;
    const sourceSelect = container.querySelector('#mat-source') as HTMLSelectElement;
    const statusSelect = container.querySelector('#mat-status') as HTMLSelectElement;

    act(() => {
      setNativeValue(descInput, 'Lançamento Confirmado FV-028');
      setNativeValue(amountInput, '432.10');
      setNativeValue(sourceSelect, 'acc-2');
      setNativeValue(statusSelect, 'cleared');
    });

    const confirmBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Lançar no extrato')
    );
    expect(confirmBtn).toBeDefined();

    await act(async () => {
      confirmBtn!.click();
    });

    expect(container.querySelector('#materialize-modal-title')).toBeNull();
    expect(latestCtx!.state.transactions.length).toBe(1);
    const createdTx = latestCtx!.state.transactions[0];
    expect(createdTx.description).toBe('Lançamento Confirmado FV-028');
    expect(createdTx.amount).toBe(432.1);
    expect(createdTx.accountId).toBe('acc-2');
    expect(createdTx.status).toBe('cleared');
    expect(createdTx.recurringRuleId).toBe('rec-1');

    // Verify acc-2 balance updated (2000 - 432.10 = 1567.90) and acc-1 untouched
    expect(latestCtx!.state.accounts.find((a) => a.id === 'acc-2')?.balance).toBe(1567.9);
    expect(latestCtx!.state.accounts.find((a) => a.id === 'acc-1')?.balance).toBe(5000);
  });
});
