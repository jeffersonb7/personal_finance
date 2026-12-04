import React, { lazy, Suspense, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { FinanceProvider, useFinance } from './store/FinanceContext';
import { Transaction } from './types/finance';
import { NavTab, Topbar } from './components/layout/Topbar';
import { QuickAddModal } from './components/layout/QuickAddModal';
import { AuthScreen } from './components/layout/AuthScreen';
import { BrandMark } from './components/ui/BrandMark';
import { DashboardView } from './components/dashboard/DashboardView';
import { BillPaymentAdjustmentModal } from './components/accounts/BillPaymentAdjustmentModal';

const ProjectionsView = lazy(() =>
  import('./components/projections/ProjectionsView').then((m) => ({ default: m.ProjectionsView }))
);
const TransactionsView = lazy(() =>
  import('./components/transactions/TransactionsView').then((m) => ({
    default: m.TransactionsView,
  }))
);
const AccountsCardsView = lazy(() =>
  import('./components/accounts/AccountsCardsView').then((m) => ({ default: m.AccountsCardsView }))
);
const PlanningView = lazy(() =>
  import('./components/budgets/PlanningView').then((m) => ({ default: m.PlanningView }))
);

const TabFallback: React.FC = () => (
  <div className="py-16 text-center text-xs text-ink-muted">Carregando...</div>
);

const AppShell: React.FC = () => {
  const {
    exportJSON,
    authUser,
    authChecked,
    isSyncing,
    apiError,
    clearApiError,
    logout,
    pendingBillAdjustments,
    updateCardBillPayment,
    dismissBillAdjustment,
  } = useFinance();
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);

  const openNewTransaction = () => {
    setEditingTransaction(null);
    setQuickAddOpen(true);
  };

  const openEditTransaction = (tx: Transaction) => {
    setEditingTransaction(tx);
    setQuickAddOpen(true);
  };

  const closeTransactionModal = () => {
    setQuickAddOpen(false);
    setEditingTransaction(null);
  };

  useEffect(() => {
    if (!authUser) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setEditingTransaction(null);
        setQuickAddOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authUser]);

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-canvas flex flex-col items-center justify-center gap-3">
        <BrandMark size="md" showWordmark />
        <p className="text-xs text-ink-muted">Verificando sessão...</p>
      </div>
    );
  }

  if (!authUser) {
    return <AuthScreen />;
  }

  const handleExportJSON = () => {
    const data = exportJSON();
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lianance-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-canvas text-ink-primary flex flex-col">
      <Topbar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenQuickAdd={openNewTransaction}
        onOpenAuth={() => {}}
        onExportJSON={handleExportJSON}
        onResetDemo={() => {}}
        authUser={authUser}
        isSyncing={isSyncing}
        onLogout={logout}
      />

      {apiError && (
        <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4">
          <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-negative-bg border border-negative-border text-xs text-negative">
            <span>{apiError}</span>
            <button
              onClick={clearApiError}
              className="p-1 rounded hover:bg-negative/10 transition-colors cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-9">
        <Suspense fallback={<TabFallback />}>
          {activeTab === 'dashboard' && (
            <DashboardView onNavigate={setActiveTab} onEditTransaction={openEditTransaction} />
          )}
          {activeTab === 'projections' && <ProjectionsView />}
          {activeTab === 'transactions' && (
            <TransactionsView
              onOpenQuickAdd={openNewTransaction}
              onEditTransaction={openEditTransaction}
            />
          )}
          {activeTab === 'accounts' && <AccountsCardsView />}
          {activeTab === 'planning' && <PlanningView />}
        </Suspense>
      </main>

      <QuickAddModal
        open={quickAddOpen}
        onClose={closeTransactionModal}
        editingTransaction={editingTransaction}
      />

      <BillPaymentAdjustmentModal
        adjustments={pendingBillAdjustments}
        onConfirm={(adj) =>
          updateCardBillPayment(adj.creditCardId, adj.billingMonth, adj.newTotal)
        }
        onDismiss={(adj) => dismissBillAdjustment(adj.creditCardId, adj.billingMonth)}
      />
    </div>
  );
};

export function App() {
  return (
    <FinanceProvider>
      <AppShell />
    </FinanceProvider>
  );
}

export default App;
