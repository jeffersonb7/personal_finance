import React, { useEffect, useState } from 'react';
import { FinanceProvider, useFinance } from './store/FinanceContext';
import { NavTab, Topbar } from './components/layout/Topbar';
import { QuickAddModal } from './components/layout/QuickAddModal';
import { DashboardView } from './components/dashboard/DashboardView';
import { ProjectionsView } from './components/projections/ProjectionsView';
import { TransactionsView } from './components/transactions/TransactionsView';
import { AccountsCardsView } from './components/accounts/AccountsCardsView';
import { PlanningView } from './components/budgets/PlanningView';

const AppShell: React.FC = () => {
  const { exportJSON, resetDemoData } = useFinance();
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  // Keyboard shortcut Cmd/Ctrl + K for quick entry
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
        onExportJSON={handleExportJSON}
        onResetDemo={handleResetDemo}
      />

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
