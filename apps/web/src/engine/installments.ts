import { Transaction, TransactionType } from '../types/finance';

export type SourceFilterValue = 'all' | 'all_accounts' | 'all_cards' | `acc:${string}` | `card:${string}`;

export interface InstallmentGroupSummary {
  groupId: string;
  description: string;
  type: TransactionType;
  categoryId: string;
  creditCardId?: string;
  accountId?: string;
  purchaseDate: string;
  installmentAmount: number;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  paidCount: number;
  remainingCount: number;
  totalInstallments: number;
  startMonth: string;
  endMonth: string;
  nextDueMonth?: string;
  isCompleted: boolean;
  installments: Transaction[];
}

export interface InstallmentPortfolioSummary {
  activeGroupCount: number;
  completedGroupCount: number;
  totalCommittedRemaining: number;
  monthlyCommitment: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function getTransactionMonthKey(tx: Transaction): string {
  return tx.creditCardId ? tx.billingMonth || tx.date.slice(0, 7) : tx.date.slice(0, 7);
}

/**
 * Checks whether a transaction matches the selected account / credit card filter.
 */
export function matchesSourceFilter(tx: Transaction, sourceFilter: SourceFilterValue): boolean {
  if (sourceFilter === 'all') return true;
  if (sourceFilter === 'all_cards') return Boolean(tx.creditCardId);
  if (sourceFilter === 'all_accounts') {
    return !tx.creditCardId && Boolean(tx.accountId || tx.toAccountId);
  }
  if (sourceFilter.startsWith('card:')) {
    const cardId = sourceFilter.slice(5);
    return tx.creditCardId === cardId;
  }
  if (sourceFilter.startsWith('acc:')) {
    const accountId = sourceFilter.slice(4);
    return tx.accountId === accountId || tx.toAccountId === accountId;
  }
  return true;
}

/**
 * Removes trailing installment suffixes like "(1/6)" or "1/6" if present in imported/manual descriptions.
 */
export function cleanInstallmentDescription(description: string): string {
  return description
    .replace(/\s*\(\s*\d+\s*\/\s*\d+\s*\)\s*$/i, '')
    .replace(/\s+\d+\s*\/\s*\d+\s*$/i, '')
    .trim();
}

/**
 * Consolidates installment transactions by `installmentGroupId` into ordered summaries.
 */
export function buildInstallmentGroups(transactions: Transaction[]): InstallmentGroupSummary[] {
  const buckets = new Map<string, Transaction[]>();

  for (const tx of transactions) {
    if (!tx.installmentGroupId) continue;
    const list = buckets.get(tx.installmentGroupId) || [];
    list.push(tx);
    buckets.set(tx.installmentGroupId, list);
  }

  const groups: InstallmentGroupSummary[] = [];

  for (const [groupId, rawItems] of buckets.entries()) {
    const installments = [...rawItems].sort((a, b) => {
      const numA = a.installmentNumber ?? Number.MAX_SAFE_INTEGER;
      const numB = b.installmentNumber ?? Number.MAX_SAFE_INTEGER;
      if (numA !== numB) return numA - numB;
      const monthA = getTransactionMonthKey(a);
      const monthB = getTransactionMonthKey(b);
      if (monthA !== monthB) return monthA.localeCompare(monthB);
      return a.date.localeCompare(b.date);
    });

    const first = installments[0];
    const totalInstallments = Math.max(
      first.totalInstallments || 0,
      installments.length
    );

    let totalAmount = 0;
    let paidAmount = 0;
    let remainingAmount = 0;
    let paidCount = 0;
    let remainingCount = 0;
    let nextDueMonth: string | undefined;

    for (const item of installments) {
      totalAmount += item.amount;
      if (item.status === 'cleared') {
        paidAmount += item.amount;
        paidCount += 1;
      } else {
        remainingAmount += item.amount;
        remainingCount += 1;
        const m = getTransactionMonthKey(item);
        if (!nextDueMonth || m < nextDueMonth) {
          nextDueMonth = m;
        }
      }
    }

    const months = installments.map(getTransactionMonthKey).sort();
    const dates = installments.map((i) => i.date).sort();
    const nextPending = installments.find((i) => i.status === 'pending');

    groups.push({
      groupId,
      description: cleanInstallmentDescription(first.description) || first.description,
      type: first.type,
      categoryId: first.categoryId,
      creditCardId: first.creditCardId,
      accountId: first.accountId,
      purchaseDate: dates[0],
      installmentAmount: round2((nextPending || first).amount),
      totalAmount: round2(totalAmount),
      paidAmount: round2(paidAmount),
      remainingAmount: round2(remainingAmount),
      paidCount,
      remainingCount,
      totalInstallments,
      startMonth: months[0],
      endMonth: months[months.length - 1],
      nextDueMonth,
      isCompleted: remainingCount === 0,
      installments,
    });
  }

  // Active groups first (highest remaining balance first), then completed groups (most recent first)
  return groups.sort((a, b) => {
    if (a.isCompleted !== b.isCompleted) return a.isCompleted ? 1 : -1;
    if (!a.isCompleted && b.remainingAmount !== a.remainingAmount) {
      return b.remainingAmount - a.remainingAmount;
    }
    return b.endMonth.localeCompare(a.endMonth);
  });
}

/**
 * Computes portfolio-level totals across installment groups.
 */
export function computeInstallmentPortfolioSummary(
  groups: InstallmentGroupSummary[]
): InstallmentPortfolioSummary {
  let activeGroupCount = 0;
  let completedGroupCount = 0;
  let totalCommittedRemaining = 0;
  let monthlyCommitment = 0;

  for (const g of groups) {
    if (g.isCompleted) {
      completedGroupCount += 1;
    } else {
      activeGroupCount += 1;
      totalCommittedRemaining += g.remainingAmount;
      monthlyCommitment += g.installmentAmount;
    }
  }

  return {
    activeGroupCount,
    completedGroupCount,
    totalCommittedRemaining: round2(totalCommittedRemaining),
    monthlyCommitment: round2(monthlyCommitment),
  };
}
