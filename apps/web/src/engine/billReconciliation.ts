import { CreditCardBillPayment, FinanceState, Transaction } from '../types/finance';
import { getCardBillForMonth, getCardBillPaidForMonth } from './projections';

export interface PaidBillDivergence {
  creditCardId: string;
  cardName: string;
  cardColor: string;
  billingMonth: string; // YYYY-MM
  previousTotal: number;
  newTotal: number;
  paidAmount: number;
  /** newTotal - paidAmount: > 0 means debit more from account; < 0 means refund excess to account */
  delta: number;
  accountId: string;
  accountName: string;
  primaryPaymentId: string;
  paymentIds: string[];
}

export type PaymentReconciliationOp =
  | { type: 'update'; paymentId: string; accountId: string; previousAmount: number; newAmount: number }
  | { type: 'delete'; paymentId: string; accountId: string; previousAmount: number };

const EPSILON = 0.005;
const round2 = (n: number): number => Math.round(n * 100) / 100;

function getCardBillPaymentsForMonth(
  payments: CreditCardBillPayment[] | undefined,
  cardId: string,
  billingMonth: string
): CreditCardBillPayment[] {
  return (payments || [])
    .filter((p) => p.creditCardId === cardId && p.billingMonth === billingMonth)
    .sort((a, b) => b.paidOn.localeCompare(a.paidOn));
}

function buildDivergence(
  state: FinanceState,
  cardId: string,
  billingMonth: string,
  previousTotal: number,
  newTotal: number
): PaidBillDivergence | null {
  const billPayments = getCardBillPaymentsForMonth(state.cardBillPayments, cardId, billingMonth);
  if (billPayments.length === 0) return null;

  const paidAmount = round2(billPayments.reduce((sum, p) => sum + p.amount, 0));
  if (paidAmount <= EPSILON) return null;

  const delta = round2(newTotal - paidAmount);
  if (Math.abs(delta) < EPSILON) return null;

  const primaryPayment = billPayments[0];
  const card = state.creditCards.find((c) => c.id === cardId);
  const account = state.accounts.find((a) => a.id === primaryPayment.accountId);

  return {
    creditCardId: cardId,
    cardName: card?.name || 'Cartão',
    cardColor: card?.color || '#2B5F8A',
    billingMonth,
    previousTotal: round2(previousTotal),
    newTotal: round2(newTotal),
    paidAmount,
    delta,
    accountId: primaryPayment.accountId,
    accountName: account?.name || 'Conta bancária',
    primaryPaymentId: primaryPayment.id,
    paymentIds: billPayments.map((p) => p.id),
  };
}

/**
 * Detects already-paid credit card bills whose total changed after a transaction
 * creation, edit, or deletion, and now diverge from the recorded paid amount.
 *
 * For multi-month installment changes, only already-paid bills whose total
 * actually changed are returned.
 */
export function detectPaidBillDivergences(
  prevState: FinanceState,
  nextTransactions: Transaction[]
): PaidBillDivergence[] {
  const payments = prevState.cardBillPayments || [];
  if (payments.length === 0) return [];

  // Collect all unique (creditCardId, billingMonth) keys that already have payments
  const paidBillKeys = new Map<string, { cardId: string; billingMonth: string }>();
  for (const p of payments) {
    if (p.amount > EPSILON && p.creditCardId && p.billingMonth) {
      const key = `${p.creditCardId}:${p.billingMonth}`;
      if (!paidBillKeys.has(key)) {
        paidBillKeys.set(key, { cardId: p.creditCardId, billingMonth: p.billingMonth });
      }
    }
  }

  const divergences: PaidBillDivergence[] = [];

  for (const { cardId, billingMonth } of paidBillKeys.values()) {
    const previousTotal = getCardBillForMonth(prevState.transactions, cardId, billingMonth);
    const newTotal = getCardBillForMonth(nextTransactions, cardId, billingMonth);

    // Only trigger when this specific bill's total actually changed
    if (Math.abs(newTotal - previousTotal) < EPSILON) continue;

    const div = buildDivergence(prevState, cardId, billingMonth, previousTotal, newTotal);
    if (div) divergences.push(div);
  }

  return divergences.sort((a, b) => a.billingMonth.localeCompare(b.billingMonth));
}

/**
 * Returns all currently divergent paid bills for a given credit card (or all cards if omitted),
 * useful for displaying a reconciliation banner/button when the user previously dismissed the prompt.
 */
export function getCardPaidBillDivergences(
  state: FinanceState,
  creditCardId?: string
): PaidBillDivergence[] {
  const payments = state.cardBillPayments || [];
  if (payments.length === 0) return [];

  const paidBillKeys = new Map<string, { cardId: string; billingMonth: string }>();
  for (const p of payments) {
    if (creditCardId && p.creditCardId !== creditCardId) continue;
    if (p.amount > EPSILON && p.creditCardId && p.billingMonth) {
      const key = `${p.creditCardId}:${p.billingMonth}`;
      if (!paidBillKeys.has(key)) {
        paidBillKeys.set(key, { cardId: p.creditCardId, billingMonth: p.billingMonth });
      }
    }
  }

  const divergences: PaidBillDivergence[] = [];
  for (const { cardId, billingMonth } of paidBillKeys.values()) {
    const currentTotal = getCardBillForMonth(state.transactions, cardId, billingMonth);
    const paidAmount = getCardBillPaidForMonth(payments, cardId, billingMonth);
    if (paidAmount > EPSILON && Math.abs(currentTotal - paidAmount) >= EPSILON) {
      const div = buildDivergence(state, cardId, billingMonth, currentTotal, currentTotal);
      if (div) divergences.push(div);
    }
  }

  return divergences.sort((a, b) => a.billingMonth.localeCompare(b.billingMonth));
}

/**
 * Computes the minimal list of payment update/delete operations needed to align
 * recorded bill payments for (creditCardId, billingMonth) with `newTotal`.
 */
export function computePaymentReconciliationPlan(
  payments: CreditCardBillPayment[] | undefined,
  creditCardId: string,
  billingMonth: string,
  newTotal: number
): PaymentReconciliationOp[] {
  const billPayments = getCardBillPaymentsForMonth(payments, creditCardId, billingMonth);
  if (billPayments.length === 0) return [];

  const targetTotal = Math.max(0, round2(newTotal));
  const paidAmount = round2(billPayments.reduce((sum, p) => sum + p.amount, 0));
  const delta = round2(targetTotal - paidAmount);

  if (Math.abs(delta) < EPSILON) return [];

  // Zeroing the bill deletes all payments and refunds them completely
  if (targetTotal <= EPSILON) {
    return billPayments.map((p) => ({
      type: 'delete',
      paymentId: p.id,
      accountId: p.accountId,
      previousAmount: p.amount,
    }));
  }

  // Increasing: add positive delta to the most recent payment
  if (delta > 0) {
    const primary = billPayments[0];
    return [
      {
        type: 'update',
        paymentId: primary.id,
        accountId: primary.accountId,
        previousAmount: primary.amount,
        newAmount: round2(primary.amount + delta),
      },
    ];
  }

  // Decreasing (delta < 0): refund excess starting from the most recent payment
  let refundRemaining = round2(-delta);
  const ops: PaymentReconciliationOp[] = [];

  for (const p of billPayments) {
    if (refundRemaining < EPSILON) break;
    if (p.amount > refundRemaining + EPSILON) {
      ops.push({
        type: 'update',
        paymentId: p.id,
        accountId: p.accountId,
        previousAmount: p.amount,
        newAmount: round2(p.amount - refundRemaining),
      });
      refundRemaining = 0;
    } else {
      ops.push({
        type: 'delete',
        paymentId: p.id,
        accountId: p.accountId,
        previousAmount: p.amount,
      });
      refundRemaining = round2(refundRemaining - p.amount);
    }
  }

  return ops;
}
