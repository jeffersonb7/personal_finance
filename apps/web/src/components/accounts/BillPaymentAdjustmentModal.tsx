import React, { useState } from 'react';
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Landmark, RefreshCw, X } from 'lucide-react';
import { PaidBillDivergence } from '../../engine/billReconciliation';
import { formatBRL, formatMonthFull } from '../../engine/formatters';

interface BillPaymentAdjustmentModalProps {
  adjustments: PaidBillDivergence[];
  onConfirm: (adjustment: PaidBillDivergence) => Promise<void>;
  onDismiss: (adjustment: PaidBillDivergence) => void;
}

export const BillPaymentAdjustmentModal: React.FC<BillPaymentAdjustmentModalProps> = ({
  adjustments,
  onConfirm,
  onDismiss,
}) => {
  const [submitting, setSubmitting] = useState(false);

  if (adjustments.length === 0) return null;

  const current = adjustments[0];
  const isIncrease = current.delta > 0;
  const isZeroed = current.newTotal <= 0.005;
  const absDelta = Math.abs(current.delta);

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      await onConfirm(current);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bill-adjustment-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-surface border border-hairline shadow-xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-hairline">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-xl bg-warning-bg text-warning flex items-center justify-center shrink-0 mt-0.5">
              <AlertTriangle className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2
                  id="bill-adjustment-title"
                  className="text-sm font-semibold text-ink-primary"
                >
                  Atualizar pagamento da fatura
                </h2>
                {adjustments.length > 1 && (
                  <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-surface-subtle text-ink-secondary">
                    1 de {adjustments.length}
                  </span>
                )}
              </div>
              <p className="text-xs text-ink-muted mt-0.5">
                O total desta fatura já paga foi alterado após a edição do lançamento.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onDismiss(current)}
            disabled={submitting}
            aria-label="Fechar"
            className="p-1 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Card & Month */}
          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-canvas border border-hairline">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="h-2.5 w-2.5 rounded-full shrink-0"
                style={{ backgroundColor: current.cardColor }}
              />
              <span className="text-xs font-semibold text-ink-primary truncate">
                {current.cardName}
              </span>
            </div>
            <span className="text-xs font-medium text-ink-secondary shrink-0">
              {formatMonthFull(current.billingMonth)}
            </span>
          </div>

          {/* Comparison */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="px-3.5 py-2.5 rounded-xl bg-canvas border border-hairline">
              <p className="text-[11px] text-ink-muted">Pago anteriormente</p>
              <p className="text-sm font-semibold text-ink-primary tabular-nums mt-0.5">
                {formatBRL(current.paidAmount)}
              </p>
            </div>
            <div className="px-3.5 py-2.5 rounded-xl bg-canvas border border-hairline">
              <p className="text-[11px] text-ink-muted">Novo total da fatura</p>
              <p className="text-sm font-semibold text-ink-primary tabular-nums mt-0.5">
                {formatBRL(current.newTotal)}
              </p>
            </div>
          </div>

          {/* Delta highlight */}
          <div
            className={`px-3.5 py-3 rounded-xl border flex items-center justify-between gap-3 ${
              isIncrease
                ? 'bg-negative-bg border-negative-border text-negative'
                : 'bg-positive-bg border-positive/20 text-positive'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {isIncrease ? (
                <ArrowUpRight className="h-4 w-4 shrink-0" />
              ) : (
                <ArrowDownLeft className="h-4 w-4 shrink-0" />
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold">
                  {isIncrease
                    ? `+${formatBRL(absDelta)} a debitar da conta`
                    : `−${formatBRL(absDelta)} a estornar na conta`}
                </p>
                <p className="text-[11px] opacity-85 mt-0.5">
                  {isZeroed
                    ? 'A fatura ficou zerada: o pagamento será removido e o valor integral estornado.'
                    : isIncrease
                      ? 'A diferença adicional será debitada atomicamente da conta pagadora.'
                      : 'O valor excedente será devolvido atomicamente ao saldo da conta pagadora.'}
                </p>
              </div>
            </div>
          </div>

          {/* Original paying account */}
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-canvas border border-hairline text-xs">
            <span className="inline-flex items-center gap-1.5 text-ink-muted">
              <Landmark className="h-3.5 w-3.5" />
              Conta do pagamento original
            </span>
            <span className="font-medium text-ink-primary truncate">{current.accountName}</span>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-hairline bg-canvas/50">
          <button
            type="button"
            onClick={() => onDismiss(current)}
            disabled={submitting}
            className="px-3.5 py-2 rounded-xl border border-hairline bg-surface hover:bg-surface-subtle text-xs font-medium text-ink-secondary transition-colors cursor-pointer disabled:opacity-50"
          >
            Manter pagamento atual
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-action-primary hover:bg-action-primary-hover text-xs font-medium text-white transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${submitting ? 'animate-spin' : ''}`} />
            {submitting ? 'Atualizando...' : 'Atualizar pagamento'}
          </button>
        </div>
      </div>
    </div>
  );
};
