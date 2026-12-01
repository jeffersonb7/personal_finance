import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { FinanceProvider, useFinance } from './store/FinanceContext';
import { NavTab, Topbar } from './components/layout/Topbar';
import { QuickAddModal } from './components/layout/QuickAddModal';
import { AuthModal } from './components/layout/AuthModal';
import { DashboardView } from './components/dashboard/DashboardView';
import { ProjectionsView } from './components/projections/ProjectionsView';
import { TransactionsView } from './components/transactions/TransactionsView';
import { AccountsCardsView } from './components/accounts/AccountsCardsView';
import { PlanningView } from './components/budgets/PlanningView';

const AppShell: React.FC = () => {
  const { exportJSON, resetDemoData, authUser, isSyncing, apiError, clearApiError, logout } =
    useFinance();
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickAddOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleExportJSON = () => {
    const data = exportJSON();
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `finvista-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleResetDemo = () => {
    if (window.confirm('Restaurar os dados de demonstração originais?')) {
      resetDemoData();
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F8F6] text-[#18181B] flex flex-col">
      <Topbar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenQuickAdd={() => setQuickAddOpen(true)}
        onOpenAuth={() => setAuthOpen(true)}
        onExportJSON={handleExportJSON}
        onResetDemo={handleResetDemo}
        authUser={authUser}
        isSyncing={isSyncing}
        onLogout={logout}
      />

      {apiError && (
        <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4">
          <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[#FDF2F1] border border-[#EBC7C4] text-xs text-[#B4433B]">
            <span>{apiError}</span>
            <button
              onClick={clearApiError}
              className="p-1 rounded hover:bg-[#F8DFDC] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-9">
        {activeTab === 'dashboard' && <DashboardView onNavigate={setActiveTab} />}
        {activeTab === 'projections' && <ProjectionsView />}
        {activeTab === 'transactions' && (
          <TransactionsView onOpenQuickAdd={() => setQuickAddOpen(true)} />
        )}
        {activeTab === 'accounts' && <AccountsCardsView />}
        {activeTab === 'planning' && <PlanningView />}
      </main>

      <QuickAddModal open={quickAddOpen} onClose={() => setQuickAddOpen(false)} />
      <AuthModal open={authOpen} onClose={() => setAuthOpen(false)} />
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
