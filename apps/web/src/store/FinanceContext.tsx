import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  Account,
  CreditCard,
  FinanceState,
  FinancialGoal,
  RecurringRule,
  Transaction,
} from '../types/finance';
import { createSeedState } from '../data/seed';
import { addMonthsToKey, computeBillingMonth, generateId } from '../engine/formatters';

const STORAGE_KEY = 'finvista_state_v1';

interface AddTransactionInput {
  description: string;
  amount: number;
  type: Transaction['type'];
  date: string;
  categoryId: string;
  accountId?: string;
  toAccountId?: string;
  creditCardId?: string;
  status: Transaction['status'];
  installments?: number;
  notes?: string;
}

interface FinanceContextValue {
  state: FinanceState;
  addTransaction: (input: AddTransactionInput) => void;
  deleteTransaction: (id: string, deleteInstallmentGroup?: boolean) => void;
  toggleTransactionStatus: (id: string) => void;
  addAccount: (acc: Omit<Account, 'id'>) => void;
  updateAccountBalance: (id: string, balance: number) => void;
  deleteAccount: (id: string) => void;
  addCreditCard: (card: Omit<CreditCard, 'id'>) => void;
  deleteCreditCard: (id: string) => void;
  updateCategoryBudget: (categoryId: string, monthlyBudget: number) => void;
  addRecurringRule: (rule: Omit<RecurringRule, 'id'>) => void;
  toggleRecurringRule: (id: string) => void;
  deleteRecurringRule: (id: string) => void;
  addGoal: (goal: Omit<FinancialGoal, 'id'>) => void;
  updateGoalProgress: (id: string, currentAmount: number) => void;
  deleteGoal: (id: string) => void;
  setSafetyThreshold: (val: number) => void;
  importCSVTransactions: (csvText: string, accountId: string) => number;
  exportJSON: () => string;
  importJSON: (jsonText: string) => boolean;
  resetDemoData: () => void;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

function loadInitialState(): FinanceState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as FinanceState;
      if (parsed && Array.isArray(parsed.accounts) && Array.isArray(parsed.transactions)) {
        return parsed;
      }
    }
  } catch {
    // fallback to seed
  }
  return createSeedState();
}

export const FinanceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<FinanceState>(loadInitialState);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota errors
    }
  }, [state]);

  const addTransaction = (input: AddTransactionInput) => {
    setState((prev) => {
      const totalInst = Math.max(1, input.installments || 1);
      const newTxs: Transaction[] = [];
      let updatedAccounts = [...prev.accounts];

      if (input.creditCardId) {
        const card = prev.creditCards.find((c) => c.id === input.creditCardId);
        const firstBillingMonth = card
          ? computeBillingMonth(input.date, card.closingDay, card.dueDay)
          : input.date.slice(0, 7);

        const perInstallment = Math.round((input.amount / totalInst) * 100) / 100;
        const groupId = totalInst > 1 ? generateId('grp') : undefined;

        for (let i = 0; i < totalInst; i++) {
          newTxs.push({
            id: generateId('tx'),
            description: input.description,
            amount: perInstallment,
            type: 'expense',
            date: input.date,
            categoryId: input.categoryId,
            creditCardId: input.creditCardId,
            billingMonth: addMonthsToKey(firstBillingMonth, i),
            status: i === 0 ? input.status : 'pending',
            installmentGroupId: groupId,
            installmentNumber: totalInst > 1 ? i + 1 : undefined,
            totalInstallments: totalInst > 1 ? totalInst : undefined,
            notes: input.notes,
          });
        }
      } else {
        const tx: Transaction = {
          id: generateId('tx'),
          description: input.description,
          amount: input.amount,
          type: input.type,
          date: input.date,
          categoryId: input.categoryId,
          accountId: input.accountId,
          toAccountId: input.toAccountId,
          status: input.status,
          notes: input.notes,
        };
        newTxs.push(tx);

        // Update account balance immediately if cleared
        if (input.status === 'cleared' && input.accountId) {
          updatedAccounts = updatedAccounts.map((acc) => {
            if (acc.id === input.accountId) {
              const delta = input.type === 'income' ? input.amount : -input.amount;
              return { ...acc, balance: Math.round((acc.balance + delta) * 100) / 100 };
            }
            if (input.type === 'transfer' && acc.id === input.toAccountId) {
              return { ...acc, balance: Math.round((acc.balance + input.amount) * 100) / 100 };
            }
            return acc;
          });
        }
      }

      return {
        ...prev,
        accounts: updatedAccounts,
        transactions: [...newTxs, ...prev.transactions],
      };
    });
  };

  const deleteTransaction = (id: string, deleteInstallmentGroup = false) => {
    setState((prev) => {
      const target = prev.transactions.find((t) => t.id === id);
      if (!target) return prev;

      const toRemoveIds = new Set<string>([id]);
      if (deleteInstallmentGroup && target.installmentGroupId) {
        prev.transactions
          .filter((t) => t.installmentGroupId === target.installmentGroupId)
          .forEach((t) => toRemoveIds.add(t.id));
      }

      let updatedAccounts = [...prev.accounts];
      // Revert balance if cleared non-card transaction
      if (!target.creditCardId && target.status === 'cleared' && target.accountId) {
        updatedAccounts = updatedAccounts.map((acc) => {
          if (acc.id === target.accountId) {
            const delta = target.type === 'income' ? -target.amount : target.amount;
            return { ...acc, balance: Math.round((acc.balance + delta) * 100) / 100 };
          }
          if (target.type === 'transfer' && acc.id === target.toAccountId) {
            return { ...acc, balance: Math.round((acc.balance - target.amount) * 100) / 100 };
          }
          return acc;
        });
      }

      return {
        ...prev,
        accounts: updatedAccounts,
        transactions: prev.transactions.filter((t) => !toRemoveIds.has(t.id)),
      };
    });
  };

  const toggleTransactionStatus = (id: string) => {
    setState((prev) => {
      const target = prev.transactions.find((t) => t.id === id);
      if (!target) return prev;
      const nextStatus: Transaction['status'] = target.status === 'cleared' ? 'pending' : 'cleared';

      let updatedAccounts = [...prev.accounts];
      if (!target.creditCardId && target.accountId) {
        updatedAccounts = updatedAccounts.map((acc) => {
          if (acc.id === target.accountId) {
            const sign = nextStatus === 'cleared' ? 1 : -1;
            const delta = (target.type === 'income' ? target.amount : -target.amount) * sign;
            return { ...acc, balance: Math.round((acc.balance + delta) * 100) / 100 };
          }
          return acc;
        });
      }

      return {
        ...prev,
        accounts: updatedAccounts,
        transactions: prev.transactions.map((t) => (t.id === id ? { ...t, status: nextStatus } : t)),
      };
    });
  };

  const addAccount = (acc: Omit<Account, 'id'>) => {
    setState((prev) => ({
      ...prev,
      accounts: [...prev.accounts, { ...acc, id: generateId('acc') }],
    }));
  };

  const updateAccountBalance = (id: string, balance: number) => {
    setState((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) => (a.id === id ? { ...a, balance } : a)),
    }));
  };

  const deleteAccount = (id: string) => {
    setState((prev) => ({
      ...prev,
      accounts: prev.accounts.filter((a) => a.id !== id),
    }));
  };

  const addCreditCard = (card: Omit<CreditCard, 'id'>) => {
    setState((prev) => ({
      ...prev,
      creditCards: [...prev.creditCards, { ...card, id: generateId('cc') }],
    }));
  };

  const deleteCreditCard = (id: string) => {
    setState((prev) => ({
      ...prev,
      creditCards: prev.creditCards.filter((c) => c.id !== id),
    }));
  };

  const updateCategoryBudget = (categoryId: string, monthlyBudget: number) => {
    setState((prev) => ({
      ...prev,
      categories: prev.categories.map((c) =>
        c.id === categoryId ? { ...c, monthlyBudget: Math.max(0, monthlyBudget) } : c
      ),
    }));
  };

  const addRecurringRule = (rule: Omit<RecurringRule, 'id'>) => {
    setState((prev) => ({
      ...prev,
      recurringRules: [...prev.recurringRules, { ...rule, id: generateId('rec') }],
    }));
  };

  const toggleRecurringRule = (id: string) => {
    setState((prev) => ({
      ...prev,
      recurringRules: prev.recurringRules.map((r) =>
        r.id === id ? { ...r, active: !r.active } : r
      ),
    }));
  };

  const deleteRecurringRule = (id: string) => {
    setState((prev) => ({
      ...prev,
      recurringRules: prev.recurringRules.filter((r) => r.id !== id),
    }));
  };

  const addGoal = (goal: Omit<FinancialGoal, 'id'>) => {
    setState((prev) => ({
      ...prev,
      goals: [...prev.goals, { ...goal, id: generateId('goal') }],
    }));
  };

  const updateGoalProgress = (id: string, currentAmount: number) => {
    setState((prev) => ({
      ...prev,
      goals: prev.goals.map((g) => (g.id === id ? { ...g, currentAmount: Math.max(0, currentAmount) } : g)),
    }));
  };

  const deleteGoal = (id: string) => {
    setState((prev) => ({
      ...prev,
      goals: prev.goals.filter((g) => g.id !== id),
    }));
  };

  const setSafetyThreshold = (val: number) => {
    setState((prev) => ({ ...prev, safetyThreshold: Math.max(0, val) }));
  };

  const importCSVTransactions = (csvText: string, accountId: string): number => {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) return 0;

    const imported: Transaction[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(/[;,]/).map((c) => c.replace(/^"|"$/g, '').trim());
      if (cols.length < 3) continue;
      const [rawDate, desc, rawVal] = cols;
      const normalizedVal = parseFloat(rawVal.replace(/\./g, '').replace(',', '.'));
      if (Number.isNaN(normalizedVal) || normalizedVal === 0) continue;

      let date = rawDate;
      if (/^\d{2}\/\d{2}\/\d{4}$/.test(rawDate)) {
        const [d, m, y] = rawDate.split('/');
        date = `${y}-${m}-${d}`;
      }

      imported.push({
        id: generateId('csv'),
        description: desc || 'Importado CSV',
        amount: Math.abs(normalizedVal),
        type: normalizedVal > 0 ? 'income' : 'expense',
        date,
        categoryId: normalizedVal > 0 ? 'cat_freelance' : 'cat_shopping',
        accountId,
        status: 'cleared',
      });
    }

    if (imported.length > 0) {
      setState((prev) => ({
        ...prev,
        transactions: [...imported, ...prev.transactions],
      }));
    }
    return imported.length;
  };

  const exportJSON = () => JSON.stringify(state, null, 2);

  const importJSON = (jsonText: string): boolean => {
    try {
      const parsed = JSON.parse(jsonText) as FinanceState;
      if (parsed && Array.isArray(parsed.accounts) && Array.isArray(parsed.transactions)) {
        setState(parsed);
        return true;
      }
    } catch {
      // invalid json
    }
    return false;
  };

  const resetDemoData = () => {
    const seed = createSeedState();
    setState(seed);
  };

  return (
    <FinanceContext.Provider
      value={{
        state,
        addTransaction,
        deleteTransaction,
        toggleTransactionStatus,
        addAccount,
        updateAccountBalance,
        deleteAccount,
        addCreditCard,
        deleteCreditCard,
        updateCategoryBudget,
        addRecurringRule,
        toggleRecurringRule,
        deleteRecurringRule,
        addGoal,
        updateGoalProgress,
        deleteGoal,
        setSafetyThreshold,
        importCSVTransactions,
        exportJSON,
        importJSON,
        resetDemoData,
      }}
    >
      {children}
    </FinanceContext.Provider>
  );
};

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) throw new Error('useFinance must be used inside FinanceProvider');
  return ctx;
}
