import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Bell,
  CalendarClock,
  Check,
  CheckCheck,
  CreditCard,
  PieChart,
} from 'lucide-react';
import { useFinance } from '../../store/FinanceContext';
import {
  AppNotification,
  generateNotifications,
  NotificationCategory,
  NotificationSeverity,
} from '../../engine/notifications';
import type { NavTab } from './Topbar';

interface NotificationBellProps {
  onNavigate: (tab: NavTab) => void;
}

const STORAGE_PREFIX = 'finvista_read_notifications_v1';

function loadReadIds(storageKey: string): string[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveReadIds(storageKey: string, ids: string[]) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(ids.slice(-200)));
  } catch {
    // ignore quota errors
  }
}

function getCategoryIcon(category: NotificationCategory) {
  switch (category) {
    case 'liquidity':
      return AlertTriangle;
    case 'card':
      return CreditCard;
    case 'budget':
      return PieChart;
    case 'bill':
    case 'recurring':
      return CalendarClock;
    default:
      return AlertCircle;
  }
}

function getSeverityStyles(severity: NotificationSeverity) {
  switch (severity) {
    case 'danger':
      return {
        iconBg: 'bg-negative-bg text-negative',
        dot: 'bg-negative',
      };
    case 'warning':
      return {
        iconBg: 'bg-warning-bg text-warning',
        dot: 'bg-warning',
      };
    default:
      return {
        iconBg: 'bg-projection-bg text-projection',
        dot: 'bg-projection',
      };
  }
}

export const NotificationBell: React.FC<NotificationBellProps> = ({ onNavigate }) => {
  const { state, authUser } = useFinance();
  const storageKey = `${STORAGE_PREFIX}_${authUser?.id || 'demo'}`;

  const [open, setOpen] = useState(false);
  const [readIds, setReadIds] = useState<string[]>(() => loadReadIds(storageKey));

  useEffect(() => {
    setReadIds(loadReadIds(storageKey));
  }, [storageKey]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const notifications = useMemo(() => generateNotifications(state), [state]);

  const readSet = useMemo(() => new Set(readIds), [readIds]);

  const sortedNotifications = useMemo(() => {
    return [...notifications].sort((a, b) => {
      const aRead = readSet.has(a.id) ? 1 : 0;
      const bRead = readSet.has(b.id) ? 1 : 0;
      return aRead - bRead;
    });
  }, [notifications, readSet]);

  const unreadNotifications = useMemo(
    () => notifications.filter((n) => !readSet.has(n.id)),
    [notifications, readSet]
  );

  const unreadCount = unreadNotifications.length;
  const hasUnreadDanger = unreadNotifications.some((n) => n.severity === 'danger');
  const hasUnreadWarning = unreadNotifications.some((n) => n.severity === 'warning');

  const markAsRead = (id: string) => {
    setReadIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      saveReadIds(storageKey, next);
      return next;
    });
  };

  const markAllAsRead = () => {
    const allIds = Array.from(new Set([...readIds, ...notifications.map((n) => n.id)]));
    setReadIds(allIds);
    saveReadIds(storageKey, allIds);
  };

  const handleOpenItem = (item: AppNotification) => {
    markAsRead(item.id);
    onNavigate(item.targetTab);
    setOpen(false);
  };

  const badgeColor = hasUnreadDanger
    ? 'bg-negative text-white'
    : hasUnreadWarning
      ? 'bg-warning text-white'
      : 'bg-action-primary text-white';

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`relative p-2 rounded-lg transition-colors cursor-pointer ${
          open
            ? 'bg-surface-subtle text-ink-primary'
            : 'text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle'
        }`}
        aria-label={
          unreadCount > 0 ? `Notificações (${unreadCount} não lidas)` : 'Notificações'
        }
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Notificações"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span
            className={`absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full text-[10px] font-semibold leading-none flex items-center justify-center tabular-nums ring-2 ring-canvas ${badgeColor}`}
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div
            role="dialog"
            aria-label="Central de notificações"
            className="absolute right-0 top-11 z-20 w-[min(92vw,360px)] rounded-xl bg-surface border border-hairline shadow-lg shadow-black/5 overflow-hidden"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-hairline">
              <div className="flex items-center gap-2">
                <h2 className="text-xs font-semibold text-ink-primary">Notificações</h2>
                {unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-surface-subtle text-ink-secondary text-[10px] font-medium tabular-nums">
                    {unreadCount} {unreadCount === 1 ? 'nova' : 'novas'}
                  </span>
                )}
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllAsRead}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-secondary hover:text-ink-primary transition-colors cursor-pointer"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Marcar lidas
                </button>
              )}
            </div>

            {sortedNotifications.length === 0 ? (
              <div className="px-5 py-9 text-center">
                <div className="mx-auto mb-2.5 h-9 w-9 rounded-full bg-surface-subtle flex items-center justify-center text-ink-muted">
                  <Bell className="h-4 w-4" />
                </div>
                <p className="text-xs font-medium text-ink-primary">Tudo em dia</p>
                <p className="mt-1 text-[11px] text-ink-muted leading-relaxed">
                  Nenhum vencimento próximo, estouro de orçamento ou alerta de liquidez.
                </p>
              </div>
            ) : (
              <ul className="max-h-[420px] overflow-y-auto divide-y divide-hairline">
                {sortedNotifications.map((item) => {
                  const isRead = readSet.has(item.id);
                  const Icon = getCategoryIcon(item.category);
                  const styles = getSeverityStyles(item.severity);

                  return (
                    <li
                      key={item.id}
                      className={`px-4 py-3 transition-colors ${
                        isRead ? 'bg-surface opacity-70 hover:opacity-100' : 'bg-surface-hover/70'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={`mt-0.5 h-7 w-7 rounded-lg shrink-0 flex items-center justify-center ${styles.iconBg}`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-medium text-ink-primary leading-snug">
                              {!isRead && (
                                <span
                                  className={`inline-block h-1.5 w-1.5 rounded-full mr-1.5 align-middle ${styles.dot}`}
                                />
                              )}
                              {item.title}
                            </p>
                            {!isRead && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  markAsRead(item.id);
                                }}
                                className="p-1 -m-1 rounded text-ink-muted hover:text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer shrink-0"
                                title="Marcar como lida"
                                aria-label={`Marcar "${item.title}" como lida`}
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>

                          <p className="mt-1 text-[11px] text-ink-secondary leading-relaxed tabular-nums">
                            {item.body}
                          </p>

                          <button
                            type="button"
                            onClick={() => handleOpenItem(item)}
                            className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-ink-primary hover:text-projection transition-colors cursor-pointer"
                          >
                            {item.actionLabel}
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
};
