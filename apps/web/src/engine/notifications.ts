import { FinanceState, RecurringRule } from '../types/finance';
import {
  addMonthsToKey,
  formatBRL,
  formatDateBR,
  getMonthKey,
  parseISODate,
  toISODate,
} from './formatters';
import {
  DEFAULT_SCENARIO,
  generateShortTermProjection,
  getCardBillForMonth,
  getCardBillRemainingForMonth,
  getRecurringRuleAmountForDate,
} from './projections';

export type NotificationSeverity = 'danger' | 'warning' | 'info';
export type NotificationCategory = 'liquidity' | 'budget' | 'bill' | 'card' | 'recurring';
export type NotificationTargetTab =
  | 'dashboard'
  | 'projections'
  | 'transactions'
  | 'accounts'
  | 'planning';

export interface AppNotification {
  id: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  body: string;
  date?: string;
  targetTab: NotificationTargetTab;
  actionLabel: string;
}

const SEVERITY_RANK: Record<NotificationSeverity, number> = {
  danger: 0,
  warning: 1,
  info: 2,
};

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function diffInDays(targetISO: string, referenceDate: Date): number {
  const target = parseISODate(targetISO);
  const ref = startOfDay(referenceDate);
  return Math.round((target.getTime() - ref.getTime()) / (1000 * 60 * 60 * 24));
}

function formatDuePhrase(offsetDays: number, verb = 'vence'): string {
  if (offsetDays === 0) return `${verb} hoje`;
  if (offsetDays === 1) return `${verb} amanhã`;
  return `${verb} em ${offsetDays} dias`;
}

function ruleOccursOnDate(rule: RecurringRule, date: Date): boolean {
  if (!rule.active) return false;
  const iso = toISODate(date);
  if (iso < rule.startDate) return false;
  if (rule.endDate && iso > rule.endDate) return false;

  const day = date.getDate();
  const lastDayOfMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const targetDay = Math.min(rule.dayOfMonth, lastDayOfMonth);

  if (rule.frequency === 'monthly') {
    return day === targetDay;
  }
  if (rule.frequency === 'yearly') {
    const start = parseISODate(rule.startDate);
    return date.getMonth() === start.getMonth() && day === targetDay;
  }
  if (rule.frequency === 'weekly' || rule.frequency === 'biweekly') {
    const start = parseISODate(rule.startDate);
    const diffDays = Math.round(
      (startOfDay(date).getTime() - startOfDay(start).getTime()) / (1000 * 60 * 60 * 24)
    );
    const step = rule.frequency === 'weekly' ? 7 : 14;
    return diffDays >= 0 && diffDays % step === 0;
  }
  return false;
}

/**
 * Generates proactive in-app financial notifications derived from current FinanceState:
 * 1. Liquidity risk in the next 30 days (negative balance or below safetyThreshold)
 * 2. Overdue or upcoming pending expense transactions (D-3..D-0)
 * 3. Upcoming active expense recurring rules (D-3..D-0) not yet materialized
 * 4. Credit card invoice closing / due dates within the next 3 days
 * 5. Category monthly budgets at >= 80% (warning) or > 100% (danger)
 */
export function generateNotifications(
  state: FinanceState,
  referenceDate: Date = new Date()
): AppNotification[] {
  const notifications: AppNotification[] = [];
  const today = startOfDay(referenceDate);
  const currentMonth = getMonthKey(today);

  // 1. Liquidity risk (next 30 days)
  if (state.accounts.length > 0) {
    const projection30d = generateShortTermProjection(state, 30, DEFAULT_SCENARIO, today);
    if (projection30d.length > 0) {
      const minPoint = projection30d.reduce(
        (min, p) => (p.baselineBalance < min.baselineBalance ? p : min),
        projection30d[0]
      );
      if (minPoint.baselineBalance < 0) {
        notifications.push({
          id: `liquidity-negative-${minPoint.date}`,
          category: 'liquidity',
          severity: 'danger',
          title: 'Risco de saldo negativo',
          body: `Em ${formatDateBR(minPoint.date)}, o saldo projetado pode chegar a ${formatBRL(minPoint.baselineBalance)}.`,
          date: minPoint.date,
          targetTab: 'projections',
          actionLabel: 'Ver projeções',
        });
      } else if (minPoint.baselineBalance < state.safetyThreshold) {
        notifications.push({
          id: `liquidity-threshold-${minPoint.date}`,
          category: 'liquidity',
          severity: 'warning',
          title: 'Saldo abaixo da reserva mínima',
          body: `Em ${formatDateBR(minPoint.date)}, a projeção (${formatBRL(minPoint.baselineBalance)}) fica abaixo de ${formatBRL(state.safetyThreshold)}.`,
          date: minPoint.date,
          targetTab: 'projections',
          actionLabel: 'Simular ajustes',
        });
      }
    }
  }

  // 2. Pending non-card expense transactions overdue or due in D-3..D-0
  for (const tx of state.transactions) {
    if (tx.status !== 'pending' || tx.type !== 'expense' || tx.creditCardId) continue;
    const delta = diffInDays(tx.date, today);
    if (delta < 0) {
      notifications.push({
        id: `tx-overdue-${tx.id}`,
        category: 'bill',
        severity: 'danger',
        title: `Conta em atraso: ${tx.description}`,
        body: `${formatBRL(tx.amount)} venceu em ${formatDateBR(tx.date)}.`,
        date: tx.date,
        targetTab: 'transactions',
        actionLabel: 'Ver extrato',
      });
    } else if (delta <= 3) {
      notifications.push({
        id: `tx-due-${tx.id}-${tx.date}`,
        category: 'bill',
        severity: delta === 0 ? 'warning' : 'info',
        title: `Conta próxima: ${tx.description}`,
        body: `${formatBRL(tx.amount)} ${formatDuePhrase(delta)} (${formatDateBR(tx.date)}).`,
        date: tx.date,
        targetTab: 'transactions',
        actionLabel: 'Ver extrato',
      });
    }
  }

  // 3. Upcoming active expense recurring rules (D-3..D-0) not yet materialized in that month
  for (const rule of state.recurringRules) {
    if (!rule.active || rule.type !== 'expense' || rule.creditCardId) continue;
    for (let offset = 0; offset <= 3; offset++) {
      const checkDate = new Date(today);
      checkDate.setDate(today.getDate() + offset);
      if (!ruleOccursOnDate(rule, checkDate)) continue;

      const iso = toISODate(checkDate);
      const monthKey = getMonthKey(checkDate);
      const alreadyMaterialized = state.transactions.some(
        (tx) => tx.recurringRuleId === rule.id && tx.date.slice(0, 7) === monthKey
      );
      if (alreadyMaterialized) continue;

      const amount = getRecurringRuleAmountForDate(rule, checkDate);
      notifications.push({
        id: `rec-due-${rule.id}-${iso}`,
        category: 'recurring',
        severity: offset === 0 ? 'warning' : 'info',
        title: `Recorrência: ${rule.description}`,
        body: `${formatBRL(amount)} previsto para ${offset === 0 ? 'hoje' : offset === 1 ? 'amanhã' : `daqui a ${offset} dias`} (${formatDateBR(iso)}).`,
        date: iso,
        targetTab: 'planning',
        actionLabel: 'Ver planejamento',
      });
      break;
    }
  }

  // 4. Credit card invoice due or closing in D-3..D-0
  for (const card of state.creditCards) {
    const seenCardEvents = new Set<string>();
    for (let offset = 0; offset <= 3; offset++) {
      const checkDate = new Date(today);
      checkDate.setDate(today.getDate() + offset);
      const day = checkDate.getDate();
      const lastDay = new Date(checkDate.getFullYear(), checkDate.getMonth() + 1, 0).getDate();
      const iso = toISODate(checkDate);
      const monthKey = getMonthKey(checkDate);

      const targetDueDay = Math.min(card.dueDay, lastDay);
      if (day === targetDueDay && !seenCardEvents.has(`due-${monthKey}`)) {
        const remainingBill = getCardBillRemainingForMonth(
          state.transactions,
          state.cardBillPayments,
          card.id,
          monthKey
        );
        if (remainingBill > 0) {
          seenCardEvents.add(`due-${monthKey}`);
          notifications.push({
            id: `card-due-${card.id}-${monthKey}`,
            category: 'card',
            severity: offset === 0 ? 'danger' : 'warning',
            title: `Fatura ${card.name}`,
            body: `${formatBRL(remainingBill)} ${formatDuePhrase(offset)} (${formatDateBR(iso)}).`,
            date: iso,
            targetTab: 'accounts',
            actionLabel: 'Ver cartões',
          });
        }
      }

      const targetClosingDay = Math.min(card.closingDay, lastDay);
      if (day === targetClosingDay) {
        const closingBillingMonth =
          card.dueDay < card.closingDay ? addMonthsToKey(monthKey, 1) : monthKey;
        if (!seenCardEvents.has(`close-${closingBillingMonth}`)) {
          const bill = getCardBillForMonth(state.transactions, card.id, closingBillingMonth);
          if (bill > 0) {
            seenCardEvents.add(`close-${closingBillingMonth}`);
            notifications.push({
              id: `card-closing-${card.id}-${closingBillingMonth}`,
              category: 'card',
              severity: 'info',
              title: `Fechamento: ${card.name}`,
              body: `Fatura em ${formatBRL(bill)} ${formatDuePhrase(offset, 'fecha')} (${formatDateBR(iso)}).`,
              date: iso,
              targetTab: 'accounts',
              actionLabel: 'Ver cartões',
            });
          }
        }
      }
    }
  }

  // 5. Monthly category budgets (>= 80% warning, > 100% danger)
  const spentByCategory = new Map<string, number>();
  for (const tx of state.transactions) {
    if (tx.type !== 'expense') continue;
    const key = tx.creditCardId ? tx.billingMonth || tx.date.slice(0, 7) : tx.date.slice(0, 7);
    if (key !== currentMonth) continue;
    spentByCategory.set(tx.categoryId, (spentByCategory.get(tx.categoryId) || 0) + tx.amount);
  }

  for (const cat of state.categories) {
    if (cat.type !== 'expense' || !cat.monthlyBudget || cat.monthlyBudget <= 0) continue;
    const spent = spentByCategory.get(cat.id) || 0;
    const ratio = spent / cat.monthlyBudget;
    const pct = Math.round(ratio * 100);

    if (ratio > 1) {
      notifications.push({
        id: `budget-over-${cat.id}-${currentMonth}`,
        category: 'budget',
        severity: 'danger',
        title: `Orçamento estourado: ${cat.name}`,
        body: `Gasto de ${formatBRL(spent)} (${pct}% do teto de ${formatBRL(cat.monthlyBudget)}).`,
        targetTab: 'planning',
        actionLabel: 'Ver orçamento',
      });
    } else if (ratio >= 0.8) {
      notifications.push({
        id: `budget-warn-${cat.id}-${currentMonth}`,
        category: 'budget',
        severity: 'warning',
        title: `Orçamento em alerta: ${cat.name}`,
        body: `Consumiu ${pct}% (${formatBRL(spent)} de ${formatBRL(cat.monthlyBudget)}).`,
        targetTab: 'planning',
        actionLabel: 'Ver orçamento',
      });
    }
  }

  return notifications.sort((a, b) => {
    const sevDiff = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (sevDiff !== 0) return sevDiff;
    if (a.date && b.date) return a.date.localeCompare(b.date);
    if (a.date) return -1;
    if (b.date) return 1;
    return a.title.localeCompare(b.title);
  });
}
