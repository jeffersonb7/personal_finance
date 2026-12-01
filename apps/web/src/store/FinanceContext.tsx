import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  Account,
  Category,
  CreditCard,
  FinanceState,
  FinancialGoal,
  RecurringRule,
  ScenarioConfig,
  Transaction,
} from '../types/finance';
import { createSeedState } from '../data/seed';
import { addMonthsToKey, computeBillingMonth, generateId } from '../engine/formatters';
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
  deleteTransaction: (id: string, deleteInstallmentGroup?: boolean) => void;
  toggleTransactionStatus: (id: string) => void;
  addAccount: (acc: Omit<Account, 'id'>) => void;
  updateAccountBalance: (id: string, balance: number) => void;
  deleteAccount: (id: string) => void;
  addCreditCard: (card: Omit<CreditCard, 'id'>) => void;
  deleteCreditCard: (id: string) => void;
  addCategory: (cat: Omit<Category, 'id'>) => void;
  deleteCategory: (categoryId: string) => void;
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

const EMPTY_STATE: FinanceState = {
  accounts: [],
  creditCards: [],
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

  const hydrateFromApi = useCallback(async (user: AuthUser) => {
    setIsSyncing(true);
    try {
      const { state: remoteState, scenarios } = await api.fetchFullState(user);
      setState(remoteState);
      setSavedScenarios(scenarios);
      setApiError(null);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Erro ao sincronizar com a API');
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
    (action: () => Promise<unknown>) => {
      if (!authUser) return false;
      setIsSyncing(true);
      action()
        .then(() => hydrateFromApi(authUser))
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
    if (runRemoteMutation(() => api.createTransaction(input))) return;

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
    if (runRemoteMutation(() => api.deleteTransaction(id, deleteInstallmentGroup))) return;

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

      return {
        ...prev,
        accounts: updatedAccounts,
        transactions: prev.transactions.filter((t) => !toRemoveIds.has(t.id)),
      };
    });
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

  const updateAccountBalance = (id: string, balance: number) => {
    if (runRemoteMutation(() => api.updateAccountBalance(id, balance))) return;
    setState((prev) => ({
      ...prev,
      accounts: prev.accounts.map((a) => (a.id === id ? { ...a, balance } : a)),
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

  const deleteCreditCard = (id: string) => {
    if (runRemoteMutation(() => api.archiveCreditCard(id))) return;
    setState((prev) => ({
      ...prev,
      creditCards: prev.creditCards.filter((c) => c.id !== id),
    }));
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
        deleteTransaction,
        toggleTransactionStatus,
        addAccount,
        updateAccountBalance,
        deleteAccount,
        addCreditCard,
        deleteCreditCard,
        addCategory,
        deleteCategory,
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
