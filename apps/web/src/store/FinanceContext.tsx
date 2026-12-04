import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  Account,
  Category,
  CreditCard,
  CreditCardBillPayment,
  FinanceState,
  FinancialGoal,
  MaterializeRecurringOverride,
  RecurringRule,
  RecurringRuleUpdateInput,
  ScenarioConfig,
  Transaction,
} from '../types/finance';
import { createSeedState } from '../data/seed';
import { addMonthsToKey, computeBillingMonth, generateId } from '../engine/formatters';
import { getRecurringRuleAmountForDate } from '../engine/projections';
import {
  computePaymentReconciliationPlan,
  detectPaidBillDivergences,
  PaidBillDivergence,
} from '../engine/billReconciliation';
import { api, AuthUser } from '../services/api';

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

export interface UpdateTransactionInput {
  description: string;
  amount: number;
  type: Transaction['type'];
  date: string;
  categoryId: string;
  accountId?: string;
  creditCardId?: string;
  installments?: number;
  status: Transaction['status'];
  notes?: string;
}

interface FinanceContextValue {
  state: FinanceState;
  authUser: AuthUser | null;
  authChecked: boolean;
  isSyncing: boolean;
  apiError: string | null;
  savedScenarios: ScenarioConfig[];
  clearApiError: () => void;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, name: string, password: string) => Promise<void>;
  logout: () => void;
  refreshFromApi: () => Promise<void>;
  saveScenario: (scenario: Omit<ScenarioConfig, 'id'>) => Promise<void>;
  deleteSavedScenario: (id: string) => Promise<void>;
  addTransaction: (input: AddTransactionInput) => void;
  updateTransaction: (id: string, input: UpdateTransactionInput) => void;
  deleteTransaction: (id: string, deleteInstallmentGroup?: boolean) => void;
  toggleTransactionStatus: (id: string) => void;
  addAccount: (acc: Omit<Account, 'id'>) => void;
  updateAccountBalance: (id: string, balance: number, annualYieldRate?: number) => void;
  updateAccount: (id: string, acc: Partial<Omit<Account, 'id'>>) => void;
  deleteAccount: (id: string) => void;
  addCreditCard: (card: Omit<CreditCard, 'id'>) => void;
  updateCreditCard: (id: string, card: Partial<Omit<CreditCard, 'id'>>) => void;
  deleteCreditCard: (id: string) => void;
  payCreditCardBill: (input: {
    creditCardId: string;
    accountId: string;
    billingMonth: string;
    amount: number;
    paidOn: string;
    notes?: string;
  }) => Promise<void>;
  deleteCardBillPayment: (paymentId: string) => Promise<void>;
  updateCardBillPayment: (
    creditCardId: string,
    billingMonth: string,
    newTotal: number
  ) => Promise<void>;
  pendingBillAdjustments: PaidBillDivergence[];
  dismissBillAdjustment: (creditCardId: string, billingMonth: string) => void;
  promptBillAdjustment: (divergence: PaidBillDivergence) => void;
  addCategory: (cat: Omit<Category, 'id'>) => void;
  deleteCategory: (categoryId: string) => void;
  updateCategoryBudget: (categoryId: string, monthlyBudget: number) => void;
  addRecurringRule: (rule: Omit<RecurringRule, 'id'>) => void;
  updateRecurringRule: (id: string, input: RecurringRuleUpdateInput) => Promise<void>;
  toggleRecurringRule: (id: string) => void;
  deleteRecurringRule: (id: string) => void;
  addRecurringRuleAmountChange: (
    ruleId: string,
    input: { amount: number; effectiveFrom: string; note?: string }
  ) => Promise<void>;
  updateRecurringRuleAmountChange: (
    ruleId: string,
    changeId: string,
    input: { amount?: number; effectiveFrom?: string; note?: string }
  ) => Promise<void>;
  deleteRecurringRuleAmountChange: (ruleId: string, changeId: string) => Promise<void>;
  materializeRecurringRules: (
    month: string,
    ruleId?: string,
    overrides?: MaterializeRecurringOverride
  ) => Promise<{ created: number; skipped: number }>;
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

const EMPTY_STATE: FinanceState = {
  accounts: [],
  creditCards: [],
  cardBillPayments: [],
  categories: [],
  transactions: [],
  recurringRules: [],
  goals: [],
  safetyThreshold: 5000,
};

export const FinanceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<FinanceState>(EMPTY_STATE);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [savedScenarios, setSavedScenarios] = useState<ScenarioConfig[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [pendingBillAdjustments, setPendingBillAdjustments] = useState<PaidBillDivergence[]>([]);

  const enqueueBillDivergences = useCallback((divergences: PaidBillDivergence[]) => {
    if (divergences.length === 0) return;
    setPendingBillAdjustments((prev) => {
      const merged = new Map<string, PaidBillDivergence>();
      for (const item of prev) {
        merged.set(`${item.creditCardId}:${item.billingMonth}`, item);
      }
      for (const item of divergences) {
        merged.set(`${item.creditCardId}:${item.billingMonth}`, item);
      }
      return Array.from(merged.values());
    });
  }, []);

  const dismissBillAdjustment = useCallback((creditCardId: string, billingMonth: string) => {
    setPendingBillAdjustments((prev) =>
      prev.filter(
        (item) => !(item.creditCardId === creditCardId && item.billingMonth === billingMonth)
      )
    );
  }, []);

  const promptBillAdjustment = useCallback((divergence: PaidBillDivergence) => {
    enqueueBillDivergences([divergence]);
  }, [enqueueBillDivergences]);

  const hydrateFromApi = useCallback(async (user: AuthUser): Promise<FinanceState | null> => {
    setIsSyncing(true);
    try {
      const { state: remoteState, scenarios } = await api.fetchFullState(user);
      setState(remoteState);
      setSavedScenarios(scenarios);
      setApiError(null);
      return remoteState;
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Erro ao sincronizar com a API');
      return null;
    } finally {
      setIsSyncing(false);
    }
  }, []);

  // Mandatory session check via HttpOnly cookie on boot
  useEffect(() => {
    api
      .me()
      .then((user) => {
        setAuthUser(user);
        return hydrateFromApi(user);
      })
      .catch(() => {
        setAuthUser(null);
        setState(EMPTY_STATE);
      })
      .finally(() => {
        setAuthChecked(true);
      });
  }, [hydrateFromApi]);

  // Persist local demo state when not authenticated
  useEffect(() => {
    if (authUser) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota errors
    }
  }, [state, authUser]);

  const runRemoteMutation = useCallback(
    (action: () => Promise<unknown>, onHydrated?: (nextState: FinanceState) => void) => {
      if (!authUser) return false;
      setIsSyncing(true);
      action()
        .then(() => hydrateFromApi(authUser))
        .then((nextState) => {
          if (nextState && onHydrated) {
            onHydrated(nextState);
          }
        })
        .catch((err) => {
          setApiError(err instanceof Error ? err.message : 'Erro ao salvar na API');
          setIsSyncing(false);
        });
      return true;
    },
    [authUser, hydrateFromApi]
  );

  const login = async (email: string, password: string) => {
    const user = await api.login(email, password);
    setAuthUser(user);
    await hydrateFromApi(user);
  };

  const register = async (email: string, name: string, password: string) => {
    const user = await api.register(email, name, password);
    setAuthUser(user);
    await hydrateFromApi(user);
  };

  const logout = () => {
    void api.logout().catch(() => {});
    setAuthUser(null);
    setSavedScenarios([]);
    setApiError(null);
    setState(EMPTY_STATE);
  };

  const refreshFromApi = async () => {
    if (authUser) await hydrateFromApi(authUser);
  };

  const saveScenario = async (scenario: Omit<ScenarioConfig, 'id'>) => {
    if (authUser) {
      await api.createScenario(scenario);
      await hydrateFromApi(authUser);
    } else {
      setSavedScenarios((prev) => [{ ...scenario, id: generateId('scen') }, ...prev]);
    }
  };

  const deleteSavedScenario = async (id: string) => {
    if (authUser) {
      await api.deleteScenario(id);
      await hydrateFromApi(authUser);
    } else {
      setSavedScenarios((prev) => prev.filter((s) => s.id !== id));
    }
  };

  const addTransaction = (input: AddTransactionInput) => {
    const prevSnapshot = state;
    if (
      runRemoteMutation(
        () => api.createTransaction(input),
        (nextState) =>
          enqueueBillDivergences(detectPaidBillDivergences(prevSnapshot, nextState.transactions))
      )
    ) {
      return;
    }

    let detectedDivergences: PaidBillDivergence[] = [];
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
            notes: input.notes?.trim() || undefined,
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
          notes: input.notes?.trim() || undefined,
        };
        newTxs.push(tx);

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

      const nextTransactions = [...newTxs, ...prev.transactions];
      detectedDivergences = detectPaidBillDivergences(prev, nextTransactions);

      return {
        ...prev,
        accounts: updatedAccounts,
        transactions: nextTransactions,
      };
    });
    if (detectedDivergences.length > 0) {
      enqueueBillDivergences(detectedDivergences);
    }
  };

  const updateTransaction = (id: string, input: UpdateTransactionInput) => {
    const prevSnapshot = state;
    const existing = state.transactions.find((t) => t.id === id);
    const totalInst = Math.max(1, input.installments || 1);
    const convertToInstallments =
      Boolean(input.creditCardId) &&
      input.type === 'expense' &&
      totalInst >= 2 &&
      !existing?.installmentGroupId;

    if (convertToInstallments && input.creditCardId) {
      if (
        runRemoteMutation(
          async () => {
            await api.createTransaction({
              description: input.description,
              amount: input.amount,
              type: 'expense',
              date: input.date,
              categoryId: input.categoryId,
              creditCardId: input.creditCardId,
              status: input.status,
              installments: totalInst,
              notes: input.notes,
            });
            await api.deleteTransaction(id, false);
          },
          (nextState) =>
            enqueueBillDivergences(detectPaidBillDivergences(prevSnapshot, nextState.transactions))
        )
      ) {
        return;
      }

      let detectedDivergences: PaidBillDivergence[] = [];
      setState((prev) => {
        const oldTx = prev.transactions.find((t) => t.id === id);
        if (!oldTx) return prev;

        let updatedAccounts = [...prev.accounts];
        if (oldTx.status === 'cleared' && oldTx.accountId && !oldTx.creditCardId) {
          updatedAccounts = updatedAccounts.map((acc) => {
            if (acc.id === oldTx.accountId) {
              const revertDelta = oldTx.type === 'income' ? -oldTx.amount : oldTx.amount;
              return { ...acc, balance: Math.round((acc.balance + revertDelta) * 100) / 100 };
            }
            return acc;
          });
        }

        const card = prev.creditCards.find((c) => c.id === input.creditCardId);
        const firstBillingMonth = card
          ? computeBillingMonth(input.date, card.closingDay, card.dueDay)
          : input.date.slice(0, 7);
        const perInstallment = Math.round((input.amount / totalInst) * 100) / 100;
        const groupId = generateId('grp');

        const newTxs: Transaction[] = [];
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
            installmentNumber: i + 1,
            totalInstallments: totalInst,
            notes: input.notes?.trim() || undefined,
          });
        }

        const nextTransactions = [...newTxs, ...prev.transactions.filter((t) => t.id !== id)];
        detectedDivergences = detectPaidBillDivergences(prev, nextTransactions);

        return {
          ...prev,
          accounts: updatedAccounts,
          transactions: nextTransactions,
        };
      });
      if (detectedDivergences.length > 0) {
        enqueueBillDivergences(detectedDivergences);
      }
      return;
    }

    let billingMonth: string | null | undefined = null;

    if (input.creditCardId) {
      if (
        existing &&
        existing.creditCardId === input.creditCardId &&
        existing.date === input.date &&
        existing.billingMonth
      ) {
        billingMonth = existing.billingMonth;
      } else {
        const card = state.creditCards.find((c) => c.id === input.creditCardId);
        billingMonth = card
          ? computeBillingMonth(input.date, card.closingDay, card.dueDay)
          : input.date.slice(0, 7);
      }
    }

    if (
      runRemoteMutation(
        () => api.updateTransaction(id, { ...input, billingMonth }),
        (nextState) =>
          enqueueBillDivergences(detectPaidBillDivergences(prevSnapshot, nextState.transactions))
      )
    ) {
      return;
    }

    let detectedDivergences: PaidBillDivergence[] = [];
    setState((prev) => {
      const oldTx = prev.transactions.find((t) => t.id === id);
      if (!oldTx) return prev;

      let updatedAccounts = [...prev.accounts];

      // Revert old balance effect if cleared on bank account
      if (oldTx.status === 'cleared' && oldTx.accountId && !oldTx.creditCardId) {
        updatedAccounts = updatedAccounts.map((acc) => {
          if (acc.id === oldTx.accountId) {
            const revertDelta = oldTx.type === 'income' ? -oldTx.amount : oldTx.amount;
            return { ...acc, balance: Math.round((acc.balance + revertDelta) * 100) / 100 };
          }
          return acc;
        });
      }

      const nextTx: Transaction = {
        ...oldTx,
        description: input.description,
        amount: input.amount,
        type: input.type,
        date: input.date,
        categoryId: input.categoryId,
        accountId: input.creditCardId ? undefined : input.accountId,
        creditCardId: input.creditCardId,
        billingMonth: input.creditCardId ? billingMonth || input.date.slice(0, 7) : undefined,
        status: input.status,
        notes: input.notes?.trim() || undefined,
      };

      // Apply new balance effect if cleared on bank account
      if (nextTx.status === 'cleared' && nextTx.accountId && !nextTx.creditCardId) {
        updatedAccounts = updatedAccounts.map((acc) => {
          if (acc.id === nextTx.accountId) {
            const applyDelta = nextTx.type === 'income' ? nextTx.amount : -nextTx.amount;
            return { ...acc, balance: Math.round((acc.balance + applyDelta) * 100) / 100 };
          }
          return acc;
        });
      }

      const nextTransactions = prev.transactions.map((t) => (t.id === id ? nextTx : t));
      detectedDivergences = detectPaidBillDivergences(prev, nextTransactions);

      return {
        ...prev,
        accounts: updatedAccounts,
        transactions: nextTransactions,
      };
    });
    if (detectedDivergences.length > 0) {
      enqueueBillDivergences(detectedDivergences);
    }
  };

  const deleteTransaction = (id: string, deleteInstallmentGroup = false) => {
    const prevSnapshot = state;
    if (
      runRemoteMutation(
        () => api.deleteTransaction(id, deleteInstallmentGroup),
        (nextState) =>
          enqueueBillDivergences(detectPaidBillDivergences(prevSnapshot, nextState.transactions))
      )
    ) {
      return;
    }

    let detectedDivergences: PaidBillDivergence[] = [];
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

      const nextTransactions = prev.transactions.filter((t) => !toRemoveIds.has(t.id));
      detectedDivergences = detectPaidBillDivergences(prev, nextTransactions);

      return {
        ...prev,
        accounts: updatedAccounts,
        transactions: nextTransactions,
      };
    });
    if (detectedDivergences.length > 0) {
      enqueueBillDivergences(detectedDivergences);
    }
  };

  const toggleTransactionStatus = (id: string) => {
    const target = state.transactions.find((t) => t.id === id);
    if (!target) return;
    const nextStatus: Transaction['status'] = target.status === 'cleared' ? 'pending' : 'cleared';

    if (runRemoteMutation(() => api.updateTransactionStatus(id, nextStatus))) return;

    setState((prev) => {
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
    if (runRemoteMutation(() => api.createAccount(acc))) return;
    setState((prev) => ({
      ...prev,
      accounts: [...prev.accounts, { ...acc, id: generateId('acc') }],
    }));
  };

  const updateAccountBalance = (id: string, balance: number, annualYieldRate?: number) => {
    if (runRemoteMutation(() => api.updateAccountBalance(id, balance, annualYieldRate))) return;
    setState((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) =>
        a.id === id
          ? {
              ...a,
              balance,
              annualYieldRate:
                annualYieldRate !== undefined
                  ? annualYieldRate > 0
                    ? annualYieldRate
                    : undefined
                  : a.annualYieldRate,
            }
          : a
      ),
    }));
  };

  const updateAccount = (id: string, acc: Partial<Omit<Account, 'id'>>) => {
    if (runRemoteMutation(() => api.updateAccount(id, acc))) return;
    setState((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) =>
        a.id === id
          ? {
              ...a,
              ...acc,
              annualYieldRate:
                acc.annualYieldRate !== undefined
                  ? acc.annualYieldRate > 0
                    ? acc.annualYieldRate
                    : undefined
                  : a.annualYieldRate,
            }
          : a
      ),
    }));
  };

  const deleteAccount = (id: string) => {
    if (runRemoteMutation(() => api.archiveAccount(id))) return;
    setState((prev) => ({
      ...prev,
      accounts: prev.accounts.filter((a) => a.id !== id),
    }));
  };

  const addCreditCard = (card: Omit<CreditCard, 'id'>) => {
    if (runRemoteMutation(() => api.createCreditCard(card))) return;
    setState((prev) => ({
      ...prev,
      creditCards: [...prev.creditCards, { ...card, id: generateId('cc') }],
    }));
  };

  const updateCreditCard = (id: string, card: Partial<Omit<CreditCard, 'id'>>) => {
    if (runRemoteMutation(() => api.updateCreditCard(id, card))) return;
    setState((prev) => {
      const oldCard = prev.creditCards.find((c) => c.id === id);
      const updatedCards = prev.creditCards.map((c) => (c.id === id ? { ...c, ...card } : c));
      const newCard = updatedCards.find((c) => c.id === id);

      const cycleChanged =
        oldCard &&
        newCard &&
        (oldCard.closingDay !== newCard.closingDay || oldCard.dueDay !== newCard.dueDay);

      const updatedTransactions =
        cycleChanged && newCard
          ? prev.transactions.map((tx) => {
              if (tx.creditCardId !== id) return tx;
              const firstMonth = computeBillingMonth(tx.date, newCard.closingDay, newCard.dueDay);
              const offset = Math.max(0, (tx.installmentNumber || 1) - 1);
              return { ...tx, billingMonth: addMonthsToKey(firstMonth, offset) };
            })
          : prev.transactions;

      return {
        ...prev,
        creditCards: updatedCards,
        transactions: updatedTransactions,
      };
    });
  };

  const deleteCreditCard = (id: string) => {
    if (runRemoteMutation(() => api.archiveCreditCard(id))) return;
    setState((prev) => ({
      ...prev,
      creditCards: prev.creditCards.filter((c) => c.id !== id),
    }));
  };

  const payCreditCardBill = async (input: {
    creditCardId: string;
    accountId: string;
    billingMonth: string;
    amount: number;
    paidOn: string;
    notes?: string;
  }) => {
    if (authUser) {
      setIsSyncing(true);
      try {
        await api.payCreditCardBill(input);
        await hydrateFromApi(authUser);
      } catch (err) {
        setApiError(err instanceof Error ? err.message : 'Erro ao registrar pagamento da fatura');
        setIsSyncing(false);
        throw err;
      }
      return;
    }

    const payment: CreditCardBillPayment = {
      id: generateId('cbp'),
      creditCardId: input.creditCardId,
      accountId: input.accountId,
      billingMonth: input.billingMonth,
      amount: Math.round(input.amount * 100) / 100,
      paidOn: input.paidOn,
      notes: input.notes?.trim() || undefined,
    };

    setState((prev) => {
      const nextPayments = [payment, ...(prev.cardBillPayments || [])];
      const billTotal = prev.transactions
        .filter(
          (t) =>
            t.creditCardId === input.creditCardId &&
            t.type === 'expense' &&
            t.billingMonth === input.billingMonth
        )
        .reduce((sum, t) => sum + t.amount, 0);
      const billPaid = nextPayments
        .filter(
          (p) =>
            p.creditCardId === input.creditCardId && p.billingMonth === input.billingMonth
        )
        .reduce((sum, p) => sum + p.amount, 0);
      const isFullyPaid = billTotal > 0 && billPaid >= billTotal - 0.005;

      return {
        ...prev,
        accounts: prev.accounts.map((acc) =>
          acc.id === input.accountId
            ? { ...acc, balance: Math.round((acc.balance - payment.amount) * 100) / 100 }
            : acc
        ),
        transactions: isFullyPaid
          ? prev.transactions.map((t) =>
              t.creditCardId === input.creditCardId &&
              t.billingMonth === input.billingMonth &&
              t.status === 'pending'
                ? { ...t, status: 'cleared' }
                : t
            )
          : prev.transactions,
        cardBillPayments: nextPayments,
      };
    });
  };

  const updateCardBillPayment = async (
    creditCardId: string,
    billingMonth: string,
    newTotal: number
  ) => {
    const ops = computePaymentReconciliationPlan(
      state.cardBillPayments,
      creditCardId,
      billingMonth,
      newTotal
    );

    if (ops.length === 0) {
      dismissBillAdjustment(creditCardId, billingMonth);
      return;
    }

    if (authUser) {
      setIsSyncing(true);
      try {
        for (const op of ops) {
          if (op.type === 'delete') {
            await api.deleteCardBillPayment(op.paymentId);
          } else {
            await api.updateCardBillPayment(op.paymentId, { amount: op.newAmount });
          }
        }
        await hydrateFromApi(authUser);
        dismissBillAdjustment(creditCardId, billingMonth);
      } catch (err) {
        setApiError(
          err instanceof Error ? err.message : 'Erro ao atualizar pagamento da fatura'
        );
        setIsSyncing(false);
        throw err;
      }
      return;
    }

    setState((prev) => {
      const localOps = computePaymentReconciliationPlan(
        prev.cardBillPayments,
        creditCardId,
        billingMonth,
        newTotal
      );
      if (localOps.length === 0) return prev;

      const balanceDeltas = new Map<string, number>();
      const updatesById = new Map<string, number>();
      const deletedIds = new Set<string>();

      for (const op of localOps) {
        if (op.type === 'delete') {
          deletedIds.add(op.paymentId);
          balanceDeltas.set(
            op.accountId,
            (balanceDeltas.get(op.accountId) || 0) + op.previousAmount
          );
        } else {
          updatesById.set(op.paymentId, op.newAmount);
          const diff = op.newAmount - op.previousAmount;
          balanceDeltas.set(op.accountId, (balanceDeltas.get(op.accountId) || 0) - diff);
        }
      }

      const nextPayments = (prev.cardBillPayments || [])
        .filter((p) => !deletedIds.has(p.id))
        .map((p) => (updatesById.has(p.id) ? { ...p, amount: updatesById.get(p.id)! } : p));

      const nextAccounts = prev.accounts.map((acc) => {
        const balDelta = balanceDeltas.get(acc.id);
        if (balDelta === undefined) return acc;
        return { ...acc, balance: Math.round((acc.balance + balDelta) * 100) / 100 };
      });

      const billTotal = prev.transactions
        .filter(
          (t) =>
            t.creditCardId === creditCardId &&
            t.type === 'expense' &&
            t.billingMonth === billingMonth
        )
        .reduce((sum, t) => sum + t.amount, 0);
      const billPaid = nextPayments
        .filter((p) => p.creditCardId === creditCardId && p.billingMonth === billingMonth)
        .reduce((sum, p) => sum + p.amount, 0);
      const isFullyPaid = billTotal > 0 && billPaid >= billTotal - 0.005;

      return {
        ...prev,
        accounts: nextAccounts,
        cardBillPayments: nextPayments,
        transactions: isFullyPaid
          ? prev.transactions.map((t) =>
              t.creditCardId === creditCardId &&
              t.billingMonth === billingMonth &&
              t.status === 'pending'
                ? { ...t, status: 'cleared' }
                : t
            )
          : prev.transactions,
      };
    });

    dismissBillAdjustment(creditCardId, billingMonth);
  };

  const deleteCardBillPayment = async (paymentId: string) => {
    if (authUser) {
      setIsSyncing(true);
      try {
        await api.deleteCardBillPayment(paymentId);
        await hydrateFromApi(authUser);
      } catch (err) {
        setApiError(err instanceof Error ? err.message : 'Erro ao estornar pagamento da fatura');
        setIsSyncing(false);
        throw err;
      }
      return;
    }

    setState((prev) => {
      const target = (prev.cardBillPayments || []).find((p) => p.id === paymentId);
      if (!target) return prev;
      return {
        ...prev,
        accounts: prev.accounts.map((acc) =>
          acc.id === target.accountId
            ? { ...acc, balance: Math.round((acc.balance + target.amount) * 100) / 100 }
            : acc
        ),
        cardBillPayments: (prev.cardBillPayments || []).filter((p) => p.id !== paymentId),
      };
    });
  };

  const addCategory = (cat: Omit<Category, 'id'>) => {
    if (runRemoteMutation(() => api.createCategory(cat))) return;
    setState((prev) => ({
      ...prev,
      categories: [...prev.categories, { ...cat, id: generateId('cat') }],
    }));
  };

  const deleteCategory = (categoryId: string) => {
    if (runRemoteMutation(() => api.deleteCategory(categoryId))) return;
    setState((prev) => ({
      ...prev,
      categories: prev.categories.filter((c) => c.id !== categoryId),
    }));
  };

  const updateCategoryBudget = (categoryId: string, monthlyBudget: number) => {
    if (runRemoteMutation(() => api.updateCategoryBudget(categoryId, monthlyBudget))) return;
    setState((prev) => ({
      ...prev,
      categories: prev.categories.map((c) =>
        c.id === categoryId ? { ...c, monthlyBudget: Math.max(0, monthlyBudget) } : c
      ),
    }));
  };

  const addRecurringRule = (rule: Omit<RecurringRule, 'id'>) => {
    if (runRemoteMutation(() => api.createRecurringRule(rule))) return;
    setState((prev) => ({
      ...prev,
      recurringRules: [...prev.recurringRules, { ...rule, id: generateId('rec') }],
    }));
  };

  const updateRecurringRule = async (id: string, input: RecurringRuleUpdateInput) => {
    if (authUser) {
      setIsSyncing(true);
      setApiError(null);
      try {
        await api.updateRecurringRule(id, input);
        await hydrateFromApi(authUser);
      } catch (err) {
        setIsSyncing(false);
        throw err;
      }
      return;
    }

    const existing = state.recurringRules.find((r) => r.id === id);
    if (!existing) throw new Error('Recorrência não encontrada.');
    if (input.description !== undefined && !input.description.trim()) {
      throw new Error('Informe uma descrição.');
    }
    if (input.amount !== undefined && (Number.isNaN(input.amount) || input.amount <= 0)) {
      throw new Error('Informe um valor maior que zero.');
    }
    if (input.dayOfMonth !== undefined && (input.dayOfMonth < 1 || input.dayOfMonth > 31)) {
      throw new Error('Informe um dia do mês entre 1 e 31.');
    }

    setState((prev) => ({
      ...prev,
      recurringRules: prev.recurringRules.map((r) => {
        if (r.id !== id) return r;
        const nextType = input.type ?? r.type;
        let nextAccountId =
          input.accountId !== undefined ? input.accountId || undefined : r.accountId;
        let nextCardId =
          input.creditCardId !== undefined ? input.creditCardId || undefined : r.creditCardId;

        if (nextType === 'income') {
          nextCardId = undefined;
        } else if (input.creditCardId) {
          nextAccountId = undefined;
        } else if (input.accountId) {
          nextCardId = undefined;
        }

        return {
          ...r,
          description: input.description !== undefined ? input.description.trim() : r.description,
          amount: input.amount !== undefined ? input.amount : r.amount,
          type: nextType,
          categoryId: input.categoryId ?? r.categoryId,
          accountId: nextAccountId,
          creditCardId: nextCardId,
          frequency: input.frequency ?? r.frequency,
          dayOfMonth: input.dayOfMonth ?? r.dayOfMonth,
          active: input.active ?? r.active,
        };
      }),
    }));
  };

  const toggleRecurringRule = (id: string) => {
    const existing = state.recurringRules.find((r) => r.id === id);
    if (!existing) return;
    if (runRemoteMutation(() => api.toggleRecurringRule(id, !existing.active))) return;
    setState((prev) => ({
      ...prev,
      recurringRules: prev.recurringRules.map((r) =>
        r.id === id ? { ...r, active: !r.active } : r
      ),
    }));
  };

  const deleteRecurringRule = (id: string) => {
    if (runRemoteMutation(() => api.deleteRecurringRule(id))) return;
    setState((prev) => ({
      ...prev,
      recurringRules: prev.recurringRules.filter((r) => r.id !== id),
    }));
  };

  const addRecurringRuleAmountChange = async (
    ruleId: string,
    input: { amount: number; effectiveFrom: string; note?: string }
  ) => {
    if (authUser) {
      setIsSyncing(true);
      try {
        await api.createRecurringRuleAmountChange(ruleId, input);
        await hydrateFromApi(authUser);
      } catch (err) {
        setIsSyncing(false);
        throw err;
      }
      return;
    }

    const rule = state.recurringRules.find((r) => r.id === ruleId);
    if (!rule) throw new Error('Recorrência não encontrada.');
    if (input.amount <= 0) throw new Error('Valor deve ser maior que zero.');
    if (input.effectiveFrom < rule.startDate) {
      throw new Error(`Vigência não pode ser anterior ao início da recorrência (${rule.startDate}).`);
    }
    if (rule.endDate && input.effectiveFrom > rule.endDate) {
      throw new Error(`Vigência não pode ser posterior ao término da recorrência (${rule.endDate}).`);
    }
    if ((rule.amountChanges || []).some((c) => c.effectiveFrom === input.effectiveFrom)) {
      throw new Error('Já existe uma alteração programada para esta data.');
    }

    setState((prev) => ({
      ...prev,
      recurringRules: prev.recurringRules.map((r) => {
        if (r.id !== ruleId) return r;
        const nextChanges = [
          ...(r.amountChanges || []),
          {
            id: generateId('rac'),
            recurringRuleId: ruleId,
            amount: input.amount,
            effectiveFrom: input.effectiveFrom,
            note: input.note?.trim() || undefined,
          },
        ].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
        return { ...r, amountChanges: nextChanges };
      }),
    }));
  };

  const updateRecurringRuleAmountChange = async (
    ruleId: string,
    changeId: string,
    input: { amount?: number; effectiveFrom?: string; note?: string }
  ) => {
    if (authUser) {
      setIsSyncing(true);
      try {
        await api.updateRecurringRuleAmountChange(ruleId, changeId, input);
        await hydrateFromApi(authUser);
      } catch (err) {
        setIsSyncing(false);
        throw err;
      }
      return;
    }

    const rule = state.recurringRules.find((r) => r.id === ruleId);
    if (!rule) throw new Error('Recorrência não encontrada.');
    if (input.amount !== undefined && input.amount <= 0) {
      throw new Error('Valor deve ser maior que zero.');
    }
    if (input.effectiveFrom !== undefined) {
      if (input.effectiveFrom < rule.startDate) {
        throw new Error(`Vigência não pode ser anterior ao início da recorrência (${rule.startDate}).`);
      }
      if (rule.endDate && input.effectiveFrom > rule.endDate) {
        throw new Error(`Vigência não pode ser posterior ao término da recorrência (${rule.endDate}).`);
      }
      if (
        (rule.amountChanges || []).some(
          (c) => c.id !== changeId && c.effectiveFrom === input.effectiveFrom
        )
      ) {
        throw new Error('Já existe uma alteração programada para esta data.');
      }
    }

    setState((prev) => ({
      ...prev,
      recurringRules: prev.recurringRules.map((r) => {
        if (r.id !== ruleId) return r;
        const nextChanges = (r.amountChanges || [])
          .map((c) =>
            c.id === changeId
              ? {
                  ...c,
                  amount: input.amount !== undefined ? input.amount : c.amount,
                  effectiveFrom: input.effectiveFrom !== undefined ? input.effectiveFrom : c.effectiveFrom,
                  note: input.note !== undefined ? input.note.trim() || undefined : c.note,
                }
              : c
          )
          .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
        return { ...r, amountChanges: nextChanges };
      }),
    }));
  };

  const deleteRecurringRuleAmountChange = async (ruleId: string, changeId: string) => {
    if (authUser) {
      setIsSyncing(true);
      try {
        await api.deleteRecurringRuleAmountChange(ruleId, changeId);
        await hydrateFromApi(authUser);
      } catch (err) {
        setIsSyncing(false);
        throw err;
      }
      return;
    }

    setState((prev) => ({
      ...prev,
      recurringRules: prev.recurringRules.map((r) =>
        r.id === ruleId
          ? { ...r, amountChanges: (r.amountChanges || []).filter((c) => c.id !== changeId) }
          : r
      ),
    }));
  };

  const materializeRecurringRules = async (
    month: string,
    ruleId?: string,
    overrides?: MaterializeRecurringOverride
  ): Promise<{ created: number; skipped: number }> => {
    if (authUser) {
      setIsSyncing(true);
      setApiError(null);
      try {
        const res = await api.materializeRecurringRules(
          month,
          ruleId,
          overrides?.status || 'cleared',
          overrides
        );
        await hydrateFromApi(authUser);
        return { created: res.data.created, skipped: res.data.skipped };
      } catch (err) {
        setApiError(err instanceof Error ? err.message : 'Erro ao materializar recorrências');
        setIsSyncing(false);
        if (ruleId && overrides) throw err;
        return { created: 0, skipped: 0 };
      }
    }

    // Local/demo mode
    const [yStr, mStr] = month.split('-');
    const year = parseInt(yStr, 10);
    const mon = parseInt(mStr, 10);
    const daysInMonth = new Date(year, mon, 0).getDate();

    const targetRules = ruleId
      ? state.recurringRules.filter((r) => r.id === ruleId)
      : state.recurringRules.filter((r) => r.active);

    let created = 0;
    let skipped = 0;

    setState((prev) => {
      let updatedAccounts = [...prev.accounts];
      const newTxs: Transaction[] = [];

      for (const rule of targetRules) {
        const alreadyExists = prev.transactions.some((tx) => {
          const txMonth = tx.creditCardId ? tx.billingMonth || tx.date.slice(0, 7) : tx.date.slice(0, 7);
          return tx.recurringRuleId === rule.id && txMonth === month;
        });

        if (alreadyExists) {
          skipped += 1;
          continue;
        }

        const day = String(Math.min(rule.dayOfMonth, daysInMonth)).padStart(2, '0');
        const defaultOccurredOn = `${month}-${day}`;
        const useOverrides = Boolean(ruleId && overrides);
        const occurredOn = (useOverrides && overrides?.occurredOn) || defaultOccurredOn;
        const effectiveAmount =
          useOverrides && overrides?.amount !== undefined
            ? overrides.amount
            : getRecurringRuleAmountForDate(rule, occurredOn);

        let accountId = rule.creditCardId ? undefined : rule.accountId;
        let creditCardId = rule.creditCardId;
        if (useOverrides) {
          if (overrides?.creditCardId && rule.type === 'expense') {
            creditCardId = overrides.creditCardId;
            accountId = undefined;
          } else if (overrides?.accountId) {
            accountId = overrides.accountId;
            creditCardId = undefined;
          }
        }

        const status: Transaction['status'] = (useOverrides && overrides?.status) || 'cleared';
        const billingMonth = creditCardId
          ? (useOverrides && overrides?.billingMonth) || month
          : undefined;

        const tx: Transaction = {
          id: generateId('tx'),
          description:
            (useOverrides && overrides?.description?.trim()) || rule.description,
          amount: effectiveAmount,
          type: rule.type,
          date: occurredOn,
          categoryId: (useOverrides && overrides?.categoryId) || rule.categoryId,
          accountId,
          creditCardId,
          billingMonth,
          status,
          recurringRuleId: rule.id,
        };
        newTxs.push(tx);
        created += 1;

        if (!creditCardId && accountId && status === 'cleared') {
          updatedAccounts = updatedAccounts.map((acc) => {
            if (acc.id !== accountId) return acc;
            const delta = rule.type === 'income' ? effectiveAmount : -effectiveAmount;
            return { ...acc, balance: Math.round((acc.balance + delta) * 100) / 100 };
          });
        }
      }

      return {
        ...prev,
        accounts: updatedAccounts,
        transactions: [...newTxs, ...prev.transactions],
      };
    });

    return { created, skipped };
  };

  const addGoal = (goal: Omit<FinancialGoal, 'id'>) => {
    if (runRemoteMutation(() => api.createGoal(goal))) return;
    setState((prev) => ({
      ...prev,
      goals: [...prev.goals, { ...goal, id: generateId('goal') }],
    }));
  };

  const updateGoalProgress = (id: string, currentAmount: number) => {
    if (runRemoteMutation(() => api.updateGoalProgress(id, currentAmount))) return;
    setState((prev) => ({
      ...prev,
      goals: prev.goals.map((g) =>
        g.id === id ? { ...g, currentAmount: Math.max(0, currentAmount) } : g
      ),
    }));
  };

  const deleteGoal = (id: string) => {
    if (runRemoteMutation(() => api.deleteGoal(id))) return;
    setState((prev) => ({
      ...prev,
      goals: prev.goals.filter((g) => g.id !== id),
    }));
  };

  const setSafetyThreshold = (val: number) => {
    setState((prev) => ({ ...prev, safetyThreshold: Math.max(0, val) }));
  };

  const importCSVTransactions = (csvText: string, accountId: string): number => {
    if (authUser) {
      runRemoteMutation(() => api.importCSV(accountId, csvText));
      return 1;
    }

    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) return 0;

    const imported: Transaction[] = [];
    for (let i = 1; i < lines.length; i++) {
      const delim = lines[i].includes(';') ? ';' : ',';
      const cols = lines[i].split(delim).map((c) => c.replace(/^"|"$/g, '').trim());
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
        authUser,
        authChecked,
        isSyncing,
        apiError,
        savedScenarios,
        clearApiError: () => setApiError(null),
        login,
        register,
        logout,
        refreshFromApi,
        saveScenario,
        deleteSavedScenario,
        addTransaction,
        updateTransaction,
        deleteTransaction,
        toggleTransactionStatus,
        addAccount,
        updateAccountBalance,
        updateAccount,
        deleteAccount,
        addCreditCard,
        updateCreditCard,
        deleteCreditCard,
        payCreditCardBill,
        updateCardBillPayment,
        deleteCardBillPayment,
        pendingBillAdjustments,
        dismissBillAdjustment,
        promptBillAdjustment,
        addCategory,
        deleteCategory,
        updateCategoryBudget,
        addRecurringRule,
        updateRecurringRule,
        toggleRecurringRule,
        deleteRecurringRule,
        addRecurringRuleAmountChange,
        updateRecurringRuleAmountChange,
        deleteRecurringRuleAmountChange,
        materializeRecurringRules,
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
