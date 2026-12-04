import React, { useEffect, useMemo } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard as CardIcon,
  Receipt,
  Repeat,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  getCardBillForMonth,
  getCardBillLifecycle,
  getCardBillPaidForMonth,
} from '../../engine/projections';
import {
  addMonthsToKey,
  formatBRL,
  formatDateBR,
  formatMonthFull,
  formatMonthLabel,
} from '../../engine/formatters';
import {
  Account,
  CardBillStatus,
  Category,
  CreditCard,
  CreditCardBillPayment,
  Transaction,
} from '../../types/finance';
import { BillStatusStyle } from './CardBillsCarousel';

interface CardBillDetailModalProps {
  open: boolean;
  card: CreditCard | null;
  billingMonth: string;
  transactions: Transaction[];
  categories: Category[];
  accounts: Account[];
  cardBillPayments?: CreditCardBillPayment[];
  billStatusMeta: Record<CardBillStatus, BillStatusStyle>;
  canPay: boolean;
  onChangeMonth: (nextMonth: string) => void;
  onPayBill: (card: CreditCard, billingMonth: string) => void;
  onDeletePayment?: (paymentId: string) => void;
  onClose: () => void;
}

export const CardBillDetailModal: React.FC<CardBillDetailModalProps> = ({
  open,
  card,
  billingMonth,
  transactions,
  categories,
  accounts,
  cardBillPayments = [],
  billStatusMeta,
  canPay,
  onChangeMonth,
  onPayBill,
  onDeletePayment,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const categoryMap = useMemo(() => {
    const map = new Map<string, Category>();
    for (const c of categories) {
      map.set(c.id, c);
    }
    return map;
  }, [categories]);

  const accountMap = useMemo(() => {
    const map = new Map<string, Account>();
    for (const a of accounts) {
      map.set(a.id, a);
    }
    return map;
  }, [accounts]);

  const billTransactions = useMemo(() => {
    if (!card || !billingMonth) return [];
    return transactions
      .filter(
        (t) =>
          t.creditCardId === card.id &&
          t.type === 'expense' &&
          t.billingMonth === billingMonth
      )
      .sort((a, b) => a.date.localeCompare(b.date) || a.description.localeCompare(b.description));
  }, [transactions, card, billingMonth]);

  const monthPayments = useMemo(() => {
    if (!card || !billingMonth) return [];
    return cardBillPayments
      .filter((p) => p.creditCardId === card.id && p.billingMonth === billingMonth)
      .sort((a, b) => b.paidOn.localeCompare(a.paidOn));
  }, [cardBillPayments, card, billingMonth]);

  const categoryBreakdown = useMemo(() => {
    const totals = new Map<string, number>();
    for (const tx of billTransactions) {
      totals.set(tx.categoryId, (totals.get(tx.categoryId) || 0) + tx.amount);
    }
    return Array.from(totals.entries())
      .map(([catId, total]) => ({
        category: categoryMap.get(catId),
        catId,
        total,
      }))
      .sort((a, b) => b.total - a.total);
  }, [billTransactions, categoryMap]);

  if (!open || !card || !billingMonth) return null;

  const totalBill = getCardBillForMonth(transactions, card.id, billingMonth);
  const paidAmount = getCardBillPaidForMonth(cardBillPayments, card.id, billingMonth);
  const lifecycle = getCardBillLifecycle(card, billingMonth, totalBill, paidAmount);
  const statusMeta = billStatusMeta[lifecycle.status];

  const prevMonth = addMonthsToKey(billingMonth, -1);
  const nextMonth = addMonthsToKey(billingMonth, 1);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="card-bill-detail-title"
    >
      <div className="fixed inset-0 bg-ink-primary/30 backdrop-blur-xs" onClick={onClose} />
      <div className="relative z-10 w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl bg-surface border border-hairline shadow-xl shadow-black/8 overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-hairline flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-surface-subtle text-ink-primary flex items-center justify-center shrink-0 mt-0.5">
              <CardIcon className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="card-bill-detail-title"
                  className="text-sm font-semibold text-ink-primary truncate"
                >
                  Fatura · {card.name}
                </h2>
                <span
                  className={`inline-flex items-center gap-0.5 text-[10px] font-medium px-2 py-0.5 rounded-full ${statusMeta.pillClass}`}
                >
                  {lifecycle.status === 'paid' && <Check className="h-2.5 w-2.5" />}
                  {statusMeta.label}
                </span>
              </div>
              <p className="text-[11px] text-ink-muted mt-0.5">
                {card.institution} · {card.brand} · Fecha {formatDateBR(lifecycle.closingDate)} ·
                Vence {formatDateBR(lifecycle.dueDate)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar detalhamento da fatura"
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Month switcher & Totals */}
        <div className="px-5 py-3.5 bg-canvas border-b border-hairline space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => onChangeMonth(prevMonth)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface border border-hairline hover:bg-surface-subtle text-xs font-medium text-ink-secondary hover:text-ink-primary transition-colors cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              {formatMonthLabel(prevMonth)}
            </button>
            <div className="text-center">
              <p className="text-xs font-semibold text-ink-primary">
                {formatMonthFull(billingMonth)}
              </p>
              <p className="text-[10px] text-ink-muted">
                {billTransactions.length}{' '}
                {billTransactions.length === 1 ? 'lançamento' : 'lançamentos'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onChangeMonth(nextMonth)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface border border-hairline hover:bg-surface-subtle text-xs font-medium text-ink-secondary hover:text-ink-primary transition-colors cursor-pointer"
            >
              {formatMonthLabel(nextMonth)}
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl bg-surface border border-hairline px-3 py-2">
              <p className="text-[10px] text-ink-muted">Total da fatura</p>
              <p className="text-sm font-semibold text-ink-primary tabular-nums mt-0.5">
                {formatBRL(lifecycle.total)}
              </p>
            </div>
            <div className="rounded-xl bg-surface border border-hairline px-3 py-2">
              <p className="text-[10px] text-ink-muted">Pago</p>
              <p className="text-sm font-semibold text-positive tabular-nums mt-0.5">
                {formatBRL(lifecycle.paid)}
              </p>
            </div>
            <div className="rounded-xl bg-surface border border-hairline px-3 py-2">
              <p className="text-[10px] text-ink-muted">Saldo restante</p>
              <p
                className={`text-sm font-semibold tabular-nums mt-0.5 ${
                  lifecycle.remaining > 0 ? 'text-ink-primary' : 'text-positive'
                }`}
              >
                {formatBRL(lifecycle.remaining)}
              </p>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {/* Category mini summary */}
          {categoryBreakdown.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {categoryBreakdown.map(({ catId, category, total }) => (
                <span
                  key={catId}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-canvas border border-hairline text-[11px] text-ink-secondary"
                >
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: category?.color || '#94949C' }}
                  />
                  <span className="font-medium text-ink-primary">
                    {category?.name || 'Sem categoria'}
                  </span>
                  <span className="tabular-nums text-ink-muted">{formatBRL(total)}</span>
                </span>
              ))}
            </div>
          )}

          {/* Transactions list */}
          <div>
            <p className="text-[11px] font-medium text-ink-muted mb-2">Lançamentos da fatura</p>
            {billTransactions.length === 0 ? (
              <div className="rounded-xl bg-canvas border border-hairline px-4 py-8 text-center">
                <Receipt className="h-6 w-6 text-ink-muted mx-auto mb-2 opacity-60" />
                <p className="text-xs font-medium text-ink-secondary">
                  Nenhum gasto registrado nesta fatura.
                </p>
                <p className="text-[11px] text-ink-muted mt-0.5">
                  Compras e parcelas alocadas em {formatMonthLabel(billingMonth)} aparecerão aqui.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-hairline rounded-xl border border-hairline bg-surface overflow-hidden">
                {billTransactions.map((tx) => {
                  const category = categoryMap.get(tx.categoryId);
                  return (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-surface-hover transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-medium text-ink-primary truncate">
                            {tx.description}
                          </span>
                          {tx.totalInstallments && tx.totalInstallments > 1 && (
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-projection-bg text-projection tabular-nums">
                              {tx.installmentNumber}/{tx.totalInstallments}
                            </span>
                          )}
                          {tx.recurringRuleId && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded bg-surface-subtle text-ink-secondary">
                              <Repeat className="h-2.5 w-2.5" />
                              Recorrente
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted mt-0.5">
                          <span className="tabular-nums">{formatDateBR(tx.date)}</span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1">
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: category?.color || '#94949C' }}
                            />
                            {category?.name || 'Sem categoria'}
                          </span>
                          {tx.notes && (
                            <>
                              <span>·</span>
                              <span className="truncate max-w-[200px]">{tx.notes}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <span className="text-xs font-semibold text-ink-primary tabular-nums whitespace-nowrap shrink-0">
                        {formatBRL(tx.amount)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Payments recorded for this bill */}
          {monthPayments.length > 0 && (
            <div>
              <p className="text-[11px] font-medium text-ink-muted mb-2">
                Pagamentos registrados nesta fatura
              </p>
              <div className="space-y-1.5">
                {monthPayments.map((p) => {
                  const acc = accountMap.get(p.accountId);
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 text-xs py-2 px-3 rounded-xl bg-canvas border border-hairline"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <CheckCircle2 className="h-3.5 w-3.5 text-positive shrink-0" />
                        <span className="text-ink-secondary truncate">
                          Pago via{' '}
                          <strong className="text-ink-primary font-medium">
                            {acc?.name || 'Conta'}
                          </strong>{' '}
                          em {formatDateBR(p.paidOn)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <span className="font-semibold text-positive tabular-nums">
                          {formatBRL(p.amount)}
                        </span>
                        {onDeletePayment && (
                          <button
                            type="button"
                            onClick={() => onDeletePayment(p.id)}
                            title="Estornar pagamento"
                            className="inline-flex items-center gap-1 text-[11px] text-ink-muted hover:text-negative transition-colors cursor-pointer"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Estornar
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-hairline bg-canvas flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-ink-muted">
            Fatura {formatMonthLabel(billingMonth)} · Total{' '}
            <strong className="text-ink-primary tabular-nums">{formatBRL(lifecycle.total)}</strong>
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer"
            >
              Fechar
            </button>
            {canPay && lifecycle.remaining > 0 && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onPayBill(card, billingMonth);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-action-primary hover:bg-action-primary-hover text-white text-xs font-medium transition-colors cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Pagar fatura
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
