import { CreditCard, FinanceState, RecurringRule } from '../types/finance';
import {
  addMonthsToKey,
  computeBillingMonth,
  formatMonthFull,
  formatMonthLabel,
  getMonthKey,
  parseISODate,
  toISODate,
} from './formatters';
import { getCardBillForMonth, getRecurringRuleAmountForDate } from './projections';

export interface CardTimelineSeriesItem {
  id: string;
  name: string;
  institution: string;
  color: string;
}

export interface CardTimelineMonthPoint {
  month: string; // YYYY-MM
  label: string; // MMM/YY
  fullLabel: string; // Mês Ano
  isCurrentMonth: boolean;
  isPastMonth: boolean;
  isFutureMonth: boolean;
  total: number;
  byCard: Record<string, number>;
}

export interface CardSpendingTimelineOptions {
  pastMonths?: number;
  futureMonths?: number;
  referenceDate?: Date;
}

export interface CardSpendingTimelineResult {
  currentMonth: string;
  cards: CardTimelineSeriesItem[];
  points: CardTimelineMonthPoint[];
  hasAnySpending: boolean;
  grandTotal: number;
  currentMonthTotal: number;
  peakMonth: { month: string; label: string; fullLabel: string; total: number } | null;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

export const CARD_TIMELINE_PALETTE = [
  '#2B5F8A', // Slate Blue
  '#1F6E52', // Deep Emerald
  '#9A671A', // Warm Amber
  '#6D4C91', // Muted Violet
  '#B84A39', // Terracotta
  '#2C7A7B', // Calm Teal
  '#475569', // Cool Slate
  '#8B5E3C', // Warm Bronze
] as const;

function resolveDistinctCardColors(creditCards: CreditCard[]): Map<string, string> {
  const assigned = new Map<string, string>();
  const usedColors = new Set<string>();
  let paletteIdx = 0;

  for (const card of creditCards) {
    const normalized = card.color?.trim().toUpperCase();
    if (normalized && !usedColors.has(normalized)) {
      assigned.set(card.id, card.color.trim());
      usedColors.add(normalized);
      continue;
    }

    // Pick next unused color from palette when card.color is missing or collides with another card
    let chosen: string | undefined;
    for (let i = 0; i < CARD_TIMELINE_PALETTE.length; i++) {
      const candidate = CARD_TIMELINE_PALETTE[(paletteIdx + i) % CARD_TIMELINE_PALETTE.length];
      if (!usedColors.has(candidate.toUpperCase())) {
        chosen = candidate;
        paletteIdx = (paletteIdx + i + 1) % CARD_TIMELINE_PALETTE.length;
        break;
      }
    }

    const finalColor = chosen ?? CARD_TIMELINE_PALETTE[paletteIdx++ % CARD_TIMELINE_PALETTE.length];
    assigned.set(card.id, finalColor);
    usedColors.add(finalColor.toUpperCase());
  }

  return assigned;
}

function clampDayToMonthISO(monthKey: string, dayOfMonth: number): string {
  const [yStr, mStr] = monthKey.split('-');
  const year = parseInt(yStr, 10);
  const month = parseInt(mStr, 10);
  const lastDay = new Date(year, month, 0).getDate();
  const clamped = Math.min(Math.max(1, dayOfMonth), lastDay);
  return `${monthKey}-${String(clamped).padStart(2, '0')}`;
}

/**
 * Computes projected (unmaterialized) recurring card expenses per billingMonth
 * for a specific credit card, respecting the card's closingDay/dueDay cycle,
 * rule startDate/endDate, frequency, and scheduled amountChanges.
 */
function computeProjectedRecurringForCard(
  card: CreditCard,
  rules: RecurringRule[],
  materializedRuleBills: Set<string>,
  currentMonthKey: string,
  windowMonthSet: Set<string>,
  windowEndMonth: string
): Map<string, number> {
  const totalsByBillingMonth = new Map<string, number>();

  const cardRules = rules.filter(
    (r) => r.active && r.type === 'expense' && r.creditCardId === card.id
  );
  if (cardRules.length === 0) return totalsByBillingMonth;

  // A purchase 1-2 months before currentMonthKey can still land in currentMonthKey
  // depending on closingDay and dueDay (e.g., dueDay < closingDay and purchase >= closingDay).
  const scanStartMonth = addMonthsToKey(currentMonthKey, -2);
  const [startY, startM] = scanStartMonth.split('-').map(Number);
  const [endY, endM] = windowEndMonth.split('-').map(Number);
  const scanStartDate = new Date(startY, startM - 1, 1);
  const scanEndDate = new Date(endY, endM, 0); // last day of windowEndMonth

  const addOccurrence = (rule: RecurringRule, occISO: string) => {
    if (occISO < rule.startDate) return;
    if (rule.endDate && occISO > rule.endDate) return;

    const targetBillingMonth = computeBillingMonth(occISO, card.closingDay, card.dueDay);
    if (targetBillingMonth < currentMonthKey) return;
    if (!windowMonthSet.has(targetBillingMonth)) return;
    if (materializedRuleBills.has(`${rule.id}:${targetBillingMonth}`)) return;

    const amount = getRecurringRuleAmountForDate(rule, occISO);
    if (amount <= 0) return;

    totalsByBillingMonth.set(
      targetBillingMonth,
      (totalsByBillingMonth.get(targetBillingMonth) || 0) + amount
    );
  };

  for (const rule of cardRules) {
    if (rule.frequency === 'monthly' || rule.frequency === 'yearly') {
      const ruleStartMonth = parseISODate(rule.startDate).getMonth() + 1;
      let cursor = scanStartMonth;
      while (cursor <= windowEndMonth) {
        const cursorMonthNum = parseInt(cursor.split('-')[1], 10);
        if (rule.frequency === 'monthly' || cursorMonthNum === ruleStartMonth) {
          const occISO = clampDayToMonthISO(cursor, rule.dayOfMonth);
          addOccurrence(rule, occISO);
        }
        cursor = addMonthsToKey(cursor, 1);
      }
    } else if (rule.frequency === 'weekly' || rule.frequency === 'biweekly') {
      const stepDays = rule.frequency === 'weekly' ? 7 : 14;
      const ruleStart = parseISODate(rule.startDate);
      const cursor = new Date(ruleStart);

      if (cursor < scanStartDate) {
        const diffDays = Math.floor(
          (scanStartDate.getTime() - cursor.getTime()) / (1000 * 60 * 60 * 24)
        );
        const steps = Math.ceil(diffDays / stepDays);
        cursor.setDate(cursor.getDate() + steps * stepDays);
      }

      while (cursor <= scanEndDate) {
        addOccurrence(rule, toISODate(cursor));
        cursor.setDate(cursor.getDate() + stepDays);
      }
    }
  }

  return totalsByBillingMonth;
}

/**
 * Aggregates monthly credit card spending across a timeline of past, current,
 * and future billing months, stacked per card.
 *
 * - Past months include actual/materialized card transactions via `getCardBillForMonth`.
 * - Current and future months combine materialized transactions (one-off purchases +
 *   installments) with active unmaterialized recurring rules linked to each card,
 *   respecting each card's closing/due cycle (`computeBillingMonth`).
 */
export function computeCardSpendingTimeline(
  state: FinanceState,
  options: CardSpendingTimelineOptions = {}
): CardSpendingTimelineResult {
  const pastMonths = Math.max(0, options.pastMonths ?? 3);
  const futureMonths = Math.max(0, options.futureMonths ?? 5);
  const referenceDate = options.referenceDate ?? new Date();
  const currentMonth = getMonthKey(referenceDate);

  const monthKeys: string[] = [];
  for (let offset = -pastMonths; offset <= futureMonths; offset++) {
    monthKeys.push(addMonthsToKey(currentMonth, offset));
  }
  const windowMonthSet = new Set(monthKeys);
  const windowEndMonth = monthKeys[monthKeys.length - 1];

  const resolvedColors = resolveDistinctCardColors(state.creditCards);
  const cards: CardTimelineSeriesItem[] = state.creditCards.map((card) => ({
    id: card.id,
    name: card.name,
    institution: card.institution,
    color: resolvedColors.get(card.id) || '#2B5F8A',
  }));

  // Index recurring rules already materialized into card transactions per billingMonth
  const materializedRuleBills = new Set<string>();
  for (const tx of state.transactions) {
    if (tx.recurringRuleId && tx.creditCardId && tx.type === 'expense') {
      const bm = tx.billingMonth || tx.date.slice(0, 7);
      materializedRuleBills.add(`${tx.recurringRuleId}:${bm}`);
    }
  }

  // Precompute projected unmaterialized recurring amounts per card & billingMonth
  const projectedRecurringByCard = new Map<string, Map<string, number>>();
  for (const card of state.creditCards) {
    projectedRecurringByCard.set(
      card.id,
      computeProjectedRecurringForCard(
        card,
        state.recurringRules,
        materializedRuleBills,
        currentMonth,
        windowMonthSet,
        windowEndMonth
      )
    );
  }

  let grandTotal = 0;
  let currentMonthTotal = 0;
  let peakMonth: { month: string; label: string; fullLabel: string; total: number } | null = null;

  const points: CardTimelineMonthPoint[] = monthKeys.map((monthKey) => {
    const byCard: Record<string, number> = {};
    let total = 0;

    for (const card of state.creditCards) {
      const actual = getCardBillForMonth(state.transactions, card.id, monthKey);
      const projectedRecurring =
        monthKey >= currentMonth
          ? projectedRecurringByCard.get(card.id)?.get(monthKey) || 0
          : 0;
      const cardTotal = round2(actual + projectedRecurring);
      byCard[card.id] = cardTotal;
      total += cardTotal;
    }

    total = round2(total);
    grandTotal = round2(grandTotal + total);

    const label = formatMonthLabel(monthKey);
    const fullLabel = formatMonthFull(monthKey);
    const isCurrentMonth = monthKey === currentMonth;

    if (isCurrentMonth) {
      currentMonthTotal = total;
    }
    if (total > 0 && (!peakMonth || total > peakMonth.total)) {
      peakMonth = { month: monthKey, label, fullLabel, total };
    }

    return {
      month: monthKey,
      label,
      fullLabel,
      isCurrentMonth,
      isPastMonth: monthKey < currentMonth,
      isFutureMonth: monthKey > currentMonth,
      total,
      byCard,
    };
  });

  return {
    currentMonth,
    cards,
    points,
    hasAnySpending: grandTotal > 0,
    grandTotal,
    currentMonthTotal,
    peakMonth,
  };
}
