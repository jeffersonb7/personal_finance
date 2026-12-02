import React, { useState } from 'react';
import {
  Plus,
  Download,
  RotateCcw,
  MoreHorizontal,
  Menu,
  X,
  Cloud,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import { AuthUser } from '../../services/api';
import { NotificationBell } from './NotificationBell';

export type NavTab = 'dashboard' | 'projections' | 'transactions' | 'accounts' | 'planning';

interface TopbarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenQuickAdd: () => void;
  onOpenAuth: () => void;
  onExportJSON: () => void;
  onResetDemo: () => void;
  authUser: AuthUser | null;
  isSyncing: boolean;
  onLogout: () => void;
}

const NAV_ITEMS: { id: NavTab; label: string }[] = [
  { id: 'dashboard', label: 'Visão Geral' },
  { id: 'projections', label: 'Projeções' },
  { id: 'transactions', label: 'Extrato' },
  { id: 'accounts', label: 'Contas & Cartões' },
  { id: 'planning', label: 'Planejamento' },
];

export const Topbar: React.FC<TopbarProps> = ({
  activeTab,
  onSelectTab,
  onOpenQuickAdd,
  onOpenAuth,
  onExportJSON,
  onResetDemo,
  authUser,
  isSyncing,
  onLogout,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 bg-canvas/90 backdrop-blur-md border-b border-hairline">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setMobileNavOpen((v) => !v)}
            className="md:hidden p-1.5 rounded-lg text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle transition-colors"
            aria-label="Menu"
          >
            {mobileNavOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <button
            onClick={() => onSelectTab('dashboard')}
            className="flex items-center gap-2.5 cursor-pointer"
          >
            <span className="h-7 w-7 rounded-lg bg-action-primary flex items-center justify-center">
              <span className="h-2.5 w-2.5 rounded-xs bg-canvas rotate-45 block" />
            </span>
            <span className="text-[15px] font-semibold tracking-tight text-ink-primary">
              FinVista
            </span>
          </button>
        </div>

        <nav className="hidden md:flex items-center gap-1 h-full">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                className={`relative h-full px-3.5 text-[13px] font-medium transition-colors cursor-pointer ${
                  active ? 'text-ink-primary' : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute bottom-0 left-3.5 right-3.5 h-[2px] bg-action-primary rounded-full" />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 relative">
          {authUser ? (
            <div className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-positive-bg text-positive text-[11px] font-medium">
              {isSyncing ? (
                <RefreshCw className="h-3 w-3 animate-spin" />
              ) : (
                <span className="h-1.5 w-1.5 rounded-full bg-positive" />
              )}
              <span className="max-w-28 truncate">{authUser.name}</span>
            </div>
          ) : (
            <button
              onClick={onOpenAuth}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface border border-hairline hover:bg-surface-subtle text-ink-primary text-xs font-medium transition-colors cursor-pointer"
            >
              <Cloud className="h-3.5 w-3.5 text-ink-secondary" />
              Conectar API
            </button>
          )}

          <button
            onClick={onOpenQuickAdd}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-action-primary hover:bg-action-primary-hover text-white text-xs font-medium transition-colors cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Lançar</span>
            <kbd className="hidden sm:inline-block ml-1 px-1.5 py-0.5 rounded bg-white/15 text-[10px] font-normal text-white/80 leading-none">
              ⌘K
            </kbd>
          </button>

          <NotificationBell onNavigate={onSelectTab} />

          <button
            onClick={() => setMenuOpen((v) => !v)}
            className="p-2 rounded-lg text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer"
            title="Mais opções"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>

          {menuOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
              <div className="absolute right-0 top-11 z-20 w-56 rounded-xl bg-surface border border-hairline shadow-lg shadow-black/5 py-1.5">
                {!authUser ? (
                  <button
                    onClick={() => {
                      onOpenAuth();
                      setMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer"
                  >
                    <Cloud className="h-3.5 w-3.5 text-projection" />
                    Entrar / Conectar API Elixir
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      onLogout();
                      setMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-negative hover:bg-negative-bg transition-colors cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Desconectar ({authUser.email})
                  </button>
                )}
                <button
                  onClick={() => {
                    onExportJSON();
                    setMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5 text-ink-secondary" />
                  Exportar backup (JSON)
                </button>
                {!authUser && (
                  <button
                    onClick={() => {
                      onResetDemo();
                      setMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-negative hover:bg-negative-bg transition-colors cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restaurar dados demo
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {mobileNavOpen && (
        <div className="md:hidden border-t border-hairline bg-surface px-4 py-2 space-y-1">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  onSelectTab(item.id);
                  setMobileNavOpen(false);
                }}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active ? 'bg-surface-subtle text-ink-primary' : 'text-ink-secondary'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
};
