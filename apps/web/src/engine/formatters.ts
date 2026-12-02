export function formatBRL(value: number, compact = false): string {
  if (compact && Math.abs(value) >= 1000) {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(value);
  }
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(value);
}

export function formatPercent(value: number, decimals = 1): string {
  return `${value.toFixed(decimals).replace('.', ',')}%`;
}

export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function formatDateBR(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function formatShortDateBR(iso: string): string {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

export function getMonthKey(date: Date | string): string {
  if (typeof date === 'string') return date.slice(0, 7);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function addMonthsToKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return getMonthKey(d);
}

const MONTHS_PT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  return `${MONTHS_PT[(m - 1) % 12]}/${String(y).slice(2)}`;
}

export function formatMonthFull(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const full = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
  ];
  return `${full[(m - 1) % 12]} ${y}`;
}

/**
 * Determines which billing month (YYYY-MM) a credit card purchase belongs to,
 * based on the card's closingDay and dueDay (1..31, Brazilian standard).
 * On shorter months, closingDay is clamped to the last valid day of the month.
 */
export function computeBillingMonth(purchaseDateISO: string, closingDay: number, dueDay: number): string {
  const date = parseISODate(purchaseDateISO);
  const day = date.getDate();
  const lastDayOfMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const effectiveClosingDay = Math.min(closingDay, lastDayOfMonth);
  let offset = 0;
  // If purchased on or after closing day, it goes to next invoice cycle
  if (day >= effectiveClosingDay) {
    offset += 1;
  }
  // If dueDay < closingDay, the bill due date falls in the following calendar month
  if (dueDay < closingDay) {
    offset += 1;
  }
  return addMonthsToKey(getMonthKey(date), offset);
}

export function generateId(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
