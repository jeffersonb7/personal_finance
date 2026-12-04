import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  getCardBillForMonth,
  getCardBillLifecycle,
  getCardBillPaidForMonth,
} from '../../engine/projections';
import { formatBRL, formatMonthLabel, formatShortDateBR } from '../../engine/formatters';
import {
  CardBillStatus,
  CreditCard,
  CreditCardBillPayment,
  Transaction,
} from '../../types/finance';
import { InfoTooltip } from '../ui/InfoTooltip';

export interface BillStatusStyle {
  label: string;
  pillClass: string;
  chipClass: string;
}

interface CardBillsCarouselProps {
  card: CreditCard;
  months: string[];
  transactions: Transaction[];
  cardBillPayments?: CreditCardBillPayment[];
  selectedMonth: string | null;
  onSelectMonth: (month: string) => void;
  billStatusMeta: Record<CardBillStatus, BillStatusStyle>;
  headerAction?: React.ReactNode;
}

export const CardBillsCarousel: React.FC<CardBillsCarouselProps> = ({
  card,
  months,
  transactions,
  cardBillPayments,
  selectedMonth,
  onSelectMonth,
  billStatusMeta,
  headerAction,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScrollLeft = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(maxScrollLeft - el.scrollLeft > 2);
  }, []);

  useEffect(() => {
    updateScrollState();
    const el = scrollRef.current;
    if (!el) return;

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateScrollState);
      observer.observe(el);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', updateScrollState);
    return () => window.removeEventListener('resize', updateScrollState);
  }, [months.length, updateScrollState]);

  const scrollByDirection = (direction: -1 | 1) => {
    const el = scrollRef.current;
    if (!el) return;
    const step = Math.max(240, Math.round(el.clientWidth * 0.75));
    el.scrollBy({ left: step * direction, behavior: 'smooth' });
  };

  const hasOverflow = canScrollLeft || canScrollRight;
  const lastMonth = months[months.length - 1];
  const rangeSummary =
    months.length <= 1
      ? 'mês atual'
      : `${months.length} meses · até ${formatMonthLabel(lastMonth)}`;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <p className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted">
          <span>Projeção de faturas ({rangeSummary})</span>
          <InfoTooltip metricKey="cardFutureBills" />
        </p>
        <div className="flex items-center gap-1.5 ml-auto">
          {hasOverflow && (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => scrollByDirection(-1)}
                disabled={!canScrollLeft}
                aria-label="Faturas anteriores"
                title="Faturas anteriores"
                className="h-6 w-6 inline-flex items-center justify-center rounded-md border border-hairline bg-surface text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle disabled:opacity-35 disabled:cursor-default transition-colors cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => scrollByDirection(1)}
                disabled={!canScrollRight}
                aria-label="Próximas faturas"
                title="Próximas faturas"
                className="h-6 w-6 inline-flex items-center justify-center rounded-md border border-hairline bg-surface text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle disabled:opacity-35 disabled:cursor-default transition-colors cursor-pointer"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {headerAction}
        </div>
      </div>

      <div className="relative">
        <div
          ref={scrollRef}
          onScroll={updateScrollState}
          className="flex gap-2 overflow-x-auto scroll-smooth snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {months.map((m, idx) => {
            const bill = getCardBillForMonth(transactions, card.id, m);
            const paid = getCardBillPaidForMonth(cardBillPayments, card.id, m);
            const cycle = getCardBillLifecycle(card, m, bill, paid);
            const isOverpaid = paid > 0.005 && paid > bill + 0.005;
            const excessAmount = isOverpaid ? Math.round((paid - bill) * 100) / 100 : 0;
            const meta = billStatusMeta[cycle.status];
            const isSelected = selectedMonth === m;

            return (
              <button
                key={m}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onSelectMonth(m)}
                title={
                  isOverpaid
                    ? `${formatMonthLabel(m)} · Pagamento excedente de ${formatBRL(excessAmount)} · Clique para revisar`
                    : cycle.status === 'paid'
                      ? `${formatMonthLabel(m)} · Fatura já paga · Clique para ver detalhes`
                      : `${formatMonthLabel(m)} · ${meta.label} · Fecha ${formatShortDateBR(cycle.closingDate)} · Vence ${formatShortDateBR(cycle.dueDate)}`
                }
                className={`snap-start shrink-0 min-w-[115px] max-w-[148px] flex-1 px-2 py-2.5 rounded-xl border text-center transition-all cursor-pointer ${
                  isOverpaid
                    ? 'bg-warning-bg/60 border-warning/40 hover:border-warning'
                    : meta.chipClass
                } ${isSelected ? 'ring-2 ring-projection/40' : ''}`}
              >
                <span className="block text-[10px] text-ink-secondary">
                  {idx === 0 ? 'Atual' : formatMonthLabel(m)}
                </span>
                <span className="block text-xs font-semibold text-ink-primary tabular-nums whitespace-nowrap mt-0.5">
                  {formatBRL(bill)}
                </span>
                <span
                  className={`inline-flex items-center justify-center gap-0.5 max-w-full text-[10px] font-medium px-1.5 py-0.5 rounded-full mt-1 ${
                    isOverpaid ? 'bg-warning-bg text-warning' : meta.pillClass
                  }`}
                >
                  {!isOverpaid && cycle.status === 'paid' && <Check className="h-2.5 w-2.5 shrink-0" />}
                  <span className="truncate">
                    {isOverpaid
                      ? `Excedente ${formatBRL(excessAmount)}`
                      : cycle.status === 'partial'
                        ? `Falta ${formatBRL(cycle.remaining)}`
                        : meta.label}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {canScrollLeft && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-5 bg-gradient-to-r from-surface to-transparent rounded-l-xl"
          />
        )}
        {canScrollRight && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-5 bg-gradient-to-l from-surface to-transparent rounded-r-xl"
          />
        )}
      </div>
    </div>
  );
};
