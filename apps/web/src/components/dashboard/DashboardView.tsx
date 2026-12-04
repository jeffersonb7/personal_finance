import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard as CardIcon,
  Landmark,
  Pencil,
  StickyNote,
} from 'lucide-react';
import { useFinance } from '../../store/FinanceContext';
import {
  computeCashCommitmentBreakdown,
  computeFinancialSummary,
  DEFAULT_SCENARIO,
  generateShortTermProjection,
  getCardBillForMonth,
  getCardBillLifecycle,
  getCardBillPaidForMonth,
} from '../../engine/projections';
import {
  formatBRL,
  formatDateBR,
  formatPercent,
  formatShortDateBR,
  getMonthKey,
} from '../../engine/formatters';
import { Transaction } from '../../types/finance';
import { NavTab } from '../layout/Topbar';
import { InfoTooltip } from '../ui/InfoTooltip';
import { Money } from '../ui/Money';
import { computeCardSpendingTimeline } from '../../engine/cardTimeline';
import { CardSpendingTimelineChart } from './CardSpendingTimelineChart';

interface DashboardViewProps {
  onNavigate: (tab: NavTab) => void;
  onEditTransaction: (tx: Transaction) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  onNavigate,
  onEditTransaction,
}) => {
  const { state } = useFinance();
  const [showCommittedItems, setShowCommittedItems] = useState(false);

  const summary = useMemo(() => computeFinancialSummary(state), [state]);
  const cashCommitment = useMemo(() => computeCashCommitmentBreakdown(state), [state]);
  const projection30d = useMemo(
    () => generateShortTermProjection(state, 30, DEFAULT_SCENARIO),
    [state]
  );

  const minProjectedPoint = useMemo(() => {
    return projection30d.reduce(
      (min, p) => (p.baselineBalance < min.baselineBalance ? p : min),
      projection30d[0]
    );
  }, [projection30d]);

  const liquidityAlert =
    minProjectedPoint && minProjectedPoint.baselineBalance < state.safetyThreshold;

  const currentMonth = getMonthKey(new Date());

  const cardSpendingTimeline = useMemo(
    () => computeCardSpendingTimeline(state),
    [state]
  );

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    let total = 0;
    for (const tx of state.transactions) {
      if (tx.type !== 'expense') continue;
      const key = tx.creditCardId ? tx.billingMonth || tx.date.slice(0, 7) : tx.date.slice(0, 7);
      if (key !== currentMonth) continue;
      map.set(tx.categoryId, (map.get(tx.categoryId) || 0) + tx.amount);
      total += tx.amount;
    }
    return {
      total,
      items: Array.from(map.entries())
        .map(([catId, value]) => {
          const cat = state.categories.find((c) => c.id === catId);
          return {
            id: catId,
            name: cat?.name || 'Outros',
            color: cat?.color || '#71717A',
            value: Math.round(value * 100) / 100,
            share: total > 0 ? (value / total) * 100 : 0,
          };
        })
        .sort((a, b) => b.value - a.value),
    };
  }, [state.transactions, state.categories, currentMonth]);

  const upcomingEvents = useMemo(() => {
    const list: { date: string; description: string; amount: number; source: string }[] = [];
    for (const pt of projection30d) {
      for (const ev of pt.events) {
        if (ev.source !== 'variable_avg') {
          list.push({
            date: pt.date,
            description: ev.description,
            amount: ev.amount,
            source: ev.source,
          });
        }
      }
    }
    return list.slice(0, 6);
  }, [projection30d]);

  const recentTxs = useMemo(() => {
    return [...state.transactions]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 7);
  }, [state.transactions]);

  const liquidAccounts = useMemo(() => {
    return state.accounts.filter((a) => a.type !== 'debt' && a.includeInLiquidity);
  }, [state.accounts]);

  const currentMonthBills = useMemo(() => {
    return state.creditCards.map((card) => {
      const total = getCardBillForMonth(state.transactions, card.id, currentMonth);
      const paid = getCardBillPaidForMonth(state.cardBillPayments, card.id, currentMonth);
      const lifecycle = getCardBillLifecycle(card, currentMonth, total, paid);
      const payments = (state.cardBillPayments || []).filter(
        (p) => p.creditCardId === card.id && p.billingMonth === currentMonth
      );
      const lastPayment = payments[0];
      const paidFromAccount = lastPayment
        ? state.accounts.find((a) => a.id === lastPayment.accountId)
        : undefined;

      return {
        card,
        lifecycle,
        lastPayment,
        paidFromAccount,
      };
    });
  }, [state.creditCards, state.transactions, state.cardBillPayments, state.accounts, currentMonth]);

  return (
    <div className="space-y-7">
      {/* Subtle Liquidity Alert */}
      {liquidityAlert && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl bg-warning-bg border border-warning-border">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 text-warning shrink-0 mt-0.5" />
            <p className="text-xs text-warning leading-relaxed">
              <strong className="font-semibold">Atenção à liquidez em {formatDateBR(minProjectedPoint.date)}:</strong>{' '}
              o saldo projetado pode chegar a{' '}
              <span className="font-semibold tabular-nums">
                {formatBRL(minProjectedPoint.baselineBalance)}
              </span>
              , abaixo da reserva mínima de {formatBRL(state.safetyThreshold)}.
            </p>
          </div>
          <button
            onClick={() => onNavigate('projections')}
            className="shrink-0 text-xs font-medium text-warning hover:opacity-80 inline-flex items-center gap-1 cursor-pointer"
          >
            Simular ajustes <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* VERDICT ROW: Single Hero Anchor + Calm Supporting Strip */}
      <section className="rounded-2xl bg-surface border border-hairline p-6 sm:p-7">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          {/* Primary Anchor */}
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary">
              Patrimônio líquido
              <InfoTooltip metricKey="netWorth" />
            </p>
            <div className="mt-1.5">
              <Money value={summary.netWorth} size="hero" className="text-ink-primary" />
            </div>
            <p className="text-xs text-ink-muted mt-2">
              {formatBRL(summary.investedBalance)} investidos
              {summary.debtBalance > 0 && ` · ${formatBRL(summary.debtBalance)} em passivos`}
            </p>
          </div>

          {/* Supporting Inline Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 sm:gap-0 sm:divide-x sm:divide-hairline border-t lg:border-t-0 border-hairline pt-5 lg:pt-0">
            <div className="sm:px-6 first:sm:pl-0">
              <p className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-secondary">
                Livre para gastar
                <InfoTooltip metricKey="safeToSpend" />
              </p>
              <div className="mt-1">
                <Money value={summary.safeToSpend} size="lg" className="text-ink-primary" />
              </div>
              <p className="text-[11px] text-ink-muted mt-0.5 tabular-nums">
                Caixa: {formatBRL(summary.liquidBalance)}
              </p>
            </div>

            <div className="sm:px-6">
              <p className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-secondary">
                Fluxo do mês
                <InfoTooltip metricKey="monthCashFlow" />
              </p>
              <div className="mt-1">
                <Money
                  value={summary.monthCashFlow}
                  size="lg"
                  showSign
                  className={summary.monthCashFlow >= 0 ? 'text-positive' : 'text-negative'}
                />
              </div>
              <p className="text-[11px] text-ink-muted mt-0.5">
                Poupança de {formatPercent(summary.savingsRate, 0)}
              </p>
            </div>

            <div className="sm:pl-6">
              <p className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-secondary">
                Autonomia (Runway)
                <InfoTooltip metricKey="runwayDays" />
              </p>
              <p className="text-xl font-semibold tracking-tight text-ink-primary tabular-nums mt-1">
                {summary.runwayDays}{' '}
                <span className="text-xs font-normal text-ink-muted">dias</span>
              </p>
              <p className="text-[11px] text-ink-muted mt-0.5">
                ≈ {(summary.runwayDays / 30).toFixed(1).replace('.', ',')} meses de reserva
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* CURRENT ACCOUNT BALANCES & MONTHLY CARD BILLS */}
      {(liquidAccounts.length > 0 || currentMonthBills.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Current Balances vs Monthly Commitments */}
          <section className="lg:col-span-7 rounded-2xl bg-surface border border-hairline p-5 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Landmark className="h-4 w-4 text-ink-secondary" />
                  <h2 className="text-sm font-semibold text-ink-primary">
                    Conta corrente vs. comprometido no mês
                  </h2>
                </div>
                <button
                  onClick={() => onNavigate('accounts')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-projection hover:opacity-80 cursor-pointer"
                >
                  Gerenciar contas <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* 3-part equation: In Checking - Committed = Free after paying */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="px-3.5 py-2.5 rounded-xl bg-canvas border border-hairline">
                  <p className="text-[11px] font-medium text-ink-secondary">Em conta corrente</p>
                  <div className="mt-1">
                    <Money
                      value={cashCommitment.checkingBalance}
                      size="md"
                      className={
                        cashCommitment.checkingBalance < 0 ? 'text-negative' : 'text-ink-primary'
                      }
                    />
                  </div>
                </div>

                <div className="px-3.5 py-2.5 rounded-xl bg-canvas border border-hairline">
                  <p className="text-[11px] font-medium text-ink-secondary">Falta pagar no mês</p>
                  <div className="mt-1">
                    <Money
                      value={
                        cashCommitment.totalCommitted > 0 ? -cashCommitment.totalCommitted : 0
                      }
                      size="md"
                      className={
                        cashCommitment.totalCommitted > 0 ? 'text-warning' : 'text-ink-muted'
                      }
                    />
                  </div>
                </div>

                <div
                  className={`px-3.5 py-2.5 rounded-xl border ${
                    cashCommitment.availableAfterCommitments >= 0
                      ? 'bg-positive-bg/50 border-positive-border'
                      : 'bg-negative-bg/60 border-negative-border'
                  }`}
                >
                  <p
                    className={`text-[11px] font-medium ${
                      cashCommitment.availableAfterCommitments >= 0
                        ? 'text-positive'
                        : 'text-negative'
                    }`}
                  >
                    Livre após compromissos
                  </p>
                  <div className="mt-1">
                    <Money
                      value={cashCommitment.availableAfterCommitments}
                      size="md"
                      className={
                        cashCommitment.availableAfterCommitments >= 0
                          ? 'text-positive'
                          : 'text-negative'
                      }
                    />
                  </div>
                </div>
              </div>

              {/* Commitment progress bar & category breakdown */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] text-ink-muted tabular-nums">
                  <span>
                    {cashCommitment.availableAfterCommitments < 0
                      ? `Faltam ${formatBRL(Math.abs(cashCommitment.availableAfterCommitments))} para cobrir todos os compromissos`
                      : `${cashCommitment.committedRatio}% do saldo em conta comprometido`}
                  </span>
                  {cashCommitment.items.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowCommittedItems((v) => !v)}
                      className="inline-flex items-center gap-1 font-medium text-projection hover:opacity-80 cursor-pointer"
                    >
                      {showCommittedItems
                        ? 'Ocultar detalhes'
                        : `Ver ${cashCommitment.items.length} ${cashCommitment.items.length === 1 ? 'item' : 'itens'}`}
                      {showCommittedItems ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  )}
                </div>

                <div className="h-1.5 w-full rounded-full bg-surface-subtle overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      cashCommitment.availableAfterCommitments < 0
                        ? 'bg-negative'
                        : cashCommitment.committedRatio >= 80
                          ? 'bg-warning'
                          : 'bg-projection'
                    }`}
                    style={{ width: `${Math.min(100, cashCommitment.committedRatio)}%` }}
                  />
                </div>

                {cashCommitment.totalCommitted > 0 && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink-secondary tabular-nums">
                    {cashCommitment.openCardBillsTotal > 0 && (
                      <span>
                        Faturas em aberto:{' '}
                        <strong className="font-medium text-ink-primary">
                          {formatBRL(cashCommitment.openCardBillsTotal)}
                        </strong>
                      </span>
                    )}
                    {cashCommitment.pendingExpensesTotal > 0 && (
                      <span>
                        Contas pendentes:{' '}
                        <strong className="font-medium text-ink-primary">
                          {formatBRL(cashCommitment.pendingExpensesTotal)}
                        </strong>
                      </span>
                    )}
                    {cashCommitment.unmaterializedRecurringTotal > 0 && (
                      <span>
                        Recorrências previstas:{' '}
                        <strong className="font-medium text-ink-primary">
                          {formatBRL(cashCommitment.unmaterializedRecurringTotal)}
                        </strong>
                      </span>
                    )}
                  </div>
                )}

                {showCommittedItems && cashCommitment.items.length > 0 && (
                  <div className="mt-2 rounded-xl bg-canvas border border-hairline divide-y divide-hairline">
                    {cashCommitment.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <span className="truncate font-medium text-ink-primary">
                            {item.label}
                          </span>
                          <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-surface border border-hairline text-ink-muted">
                            {item.kind === 'card_bill'
                              ? 'Fatura'
                              : item.kind === 'pending_tx'
                                ? 'Pendente'
                                : 'Recorrente'}
                          </span>
                        </div>
                        <div className="shrink-0 flex items-center gap-2.5 tabular-nums">
                          {item.date && (
                            <span className="text-[11px] text-ink-muted">
                              {formatShortDateBR(item.date)}
                            </span>
                          )}
                          <Money value={-item.amount} size="sm" className="text-ink-primary" />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Individual Liquid Accounts */}
            {liquidAccounts.length === 0 ? (
              <p className="text-xs text-ink-muted py-1">
                Nenhuma conta marcada como liquidez imediata.
              </p>
            ) : (
              <div className="pt-3 border-t border-hairline">
                <p className="text-[11px] font-medium text-ink-muted mb-2">Contas incluídas</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {liquidAccounts.map((acc) => (
                    <div
                      key={acc.id}
                      className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-canvas border border-hairline"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-ink-primary truncate">{acc.name}</p>
                        <p className="text-[11px] text-ink-muted truncate">{acc.institution}</p>
                      </div>
                      <Money
                        value={acc.balance}
                        size="sm"
                        className={acc.balance < 0 ? 'text-negative' : 'text-ink-primary'}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Current Month Credit Card Bills Status */}
          <section className="lg:col-span-5 rounded-2xl bg-surface border border-hairline p-5">
            <div className="flex items-center justify-between mb-3.5">
              <div className="flex items-center gap-2">
                <CardIcon className="h-4 w-4 text-ink-secondary" />
                <h2 className="text-sm font-semibold text-ink-primary">Faturas do mês</h2>
              </div>
              <button
                onClick={() => onNavigate('accounts')}
                className="inline-flex items-center gap-1 text-xs font-medium text-projection hover:opacity-80 cursor-pointer"
              >
                Pagar / detalhes <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
            {currentMonthBills.length === 0 ? (
              <p className="text-xs text-ink-muted py-2">Nenhum cartão de crédito cadastrado.</p>
            ) : (
              <div className="space-y-2">
                {currentMonthBills.map(({ card, lifecycle, lastPayment, paidFromAccount }) => {
                  const { total, remaining, status, closingDate, dueDate } = lifecycle;
                  return (
                    <div
                      key={card.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-canvas border border-hairline"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-xs font-medium text-ink-primary truncate">{card.name}</p>
                          <span
                            className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full shrink-0 ${
                              status === 'paid'
                                ? 'bg-positive-bg text-positive'
                                : status === 'overdue'
                                  ? 'bg-negative-bg text-negative'
                                  : status === 'closed' || status === 'partial'
                                    ? 'bg-warning-bg text-warning'
                                    : 'bg-projection-bg text-projection'
                            }`}
                          >
                            {status === 'paid'
                              ? 'Paga'
                              : status === 'overdue'
                                ? 'Vencida'
                                : status === 'closed'
                                  ? 'Fechada'
                                  : status === 'partial'
                                    ? 'Parcial'
                                    : 'Aberta'}
                          </span>
                        </div>
                        {status === 'paid' && lastPayment ? (
                          <p className="text-[11px] text-positive inline-flex items-center gap-1 truncate mt-0.5">
                            <CheckCircle2 className="h-3 w-3 shrink-0" />
                            <span>
                              Paga em {formatDateBR(lastPayment.paidOn)}
                              {paidFromAccount ? ` · ${paidFromAccount.name}` : ''}
                            </span>
                          </p>
                        ) : status === 'partial' ? (
                          <p className="text-[11px] text-warning tabular-nums mt-0.5">
                            Falta {formatBRL(remaining)} · vence {formatShortDateBR(dueDate)}
                          </p>
                        ) : status === 'overdue' ? (
                          <p className="text-[11px] text-negative mt-0.5">
                            Venceu em {formatShortDateBR(dueDate)}
                          </p>
                        ) : status === 'closed' ? (
                          <p className="text-[11px] text-warning mt-0.5">
                            Fechou {formatShortDateBR(closingDate)} · vence {formatShortDateBR(dueDate)}
                          </p>
                        ) : (
                          <p className="text-[11px] text-ink-muted mt-0.5">
                            {total > 0
                              ? `Fecha ${formatShortDateBR(closingDate)} · vence ${formatShortDateBR(dueDate)}`
                              : 'Sem lançamentos no mês'}
                          </p>
                        )}
                      </div>
                      <div className="text-right shrink-0">
                        <Money
                          value={total}
                          size="sm"
                          className={
                            status === 'paid'
                              ? 'text-positive'
                              : status === 'overdue'
                                ? 'text-negative'
                                : 'text-ink-primary'
                          }
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ASYMMETRIC WORKSPACE (65% Left / 35% Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (65% -> 8 cols) */}
        <div className="lg:col-span-8 space-y-6">
          {/* 30-day Cash Flow Projection */}
          <section className="rounded-2xl bg-surface border border-hairline p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6">
              <div>
                <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-primary">
                  Saldo líquido projetado · próximos 30 dias
                  <InfoTooltip metricKey="shortTermProjection30d" />
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Considera contas fixas, faturas de cartão e média diária variável
                </p>
              </div>
              <button
                onClick={() => onNavigate('projections')}
                className="inline-flex items-center gap-1 text-xs font-medium text-projection hover:opacity-80 cursor-pointer self-start"
              >
                Simular cenários <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={projection30d} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="softPetrolFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#2B5F8A" stopOpacity={0.11} />
                      <stop offset="100%" stopColor="#2B5F8A" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EAEAE6" vertical={false} />
                  <XAxis
                    dataKey="label"
                    stroke="#94949C"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    interval={4}
                  />
                  <YAxis
                    stroke="#94949C"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => formatBRL(v, true)}
                    width={62}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#EAEAE6',
                      borderRadius: '10px',
                      boxShadow: '0 4px 16px rgba(0,0,0,0.06)',
                      fontSize: '12px',
                      color: '#18181B',
                    }}
                    formatter={(value: number) => [formatBRL(value), 'Saldo projetado']}
                  />
                  <ReferenceLine
                    y={state.safetyThreshold}
                    stroke="#9A671A"
                    strokeDasharray="4 4"
                    label={{
                      value: 'Reserva mínima',
                      position: 'insideTopRight',
                      fill: '#9A671A',
                      fontSize: 10,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="baselineBalance"
                    stroke="#2B5F8A"
                    strokeWidth={2}
                    fill="url(#softPetrolFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Credit Card Spending Timeline (Stacked by Card) */}
          <CardSpendingTimelineChart
            timeline={cardSpendingTimeline}
            onNavigate={onNavigate}
          />

          {/* Clean Recent Activity Ledger */}
          <section className="rounded-2xl bg-surface border border-hairline overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-hairline">
              <h2 className="text-sm font-semibold text-ink-primary">Últimos lançamentos</h2>
              <button
                onClick={() => onNavigate('transactions')}
                className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary hover:text-ink-primary transition-colors cursor-pointer"
              >
                Ver extrato completo <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="divide-y divide-hairline">
              {recentTxs.map((tx) => {
                const cat = state.categories.find((c) => c.id === tx.categoryId);
                return (
                  <div
                    key={tx.id}
                    className="group flex items-center justify-between px-6 py-3.5 hover:bg-surface-hover transition-colors"
                  >
                    <div className="min-w-0 pr-4">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-ink-primary truncate">
                          {tx.description}
                        </p>
                        {tx.totalInstallments && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-surface-subtle text-ink-secondary shrink-0">
                            {tx.installmentNumber}/{tx.totalInstallments}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-ink-muted mt-0.5">
                        {formatDateBR(tx.date)} · {cat?.name || 'Geral'}
                      </p>
                      {tx.notes && (
                        <p
                          title={tx.notes}
                          className="mt-0.5 flex items-center gap-1 text-[11px] text-ink-muted truncate"
                        >
                          <StickyNote className="h-3 w-3 shrink-0 text-ink-muted/80" />
                          <span className="truncate">{tx.notes}</span>
                        </p>
                      )}
                    </div>
                    <div className="shrink-0 flex items-center gap-2 text-right">
                      <Money
                        value={tx.type === 'income' ? tx.amount : -tx.amount}
                        showSign={tx.type === 'income'}
                        size="md"
                        className={tx.type === 'income' ? 'text-positive' : 'text-ink-primary'}
                      />
                      <button
                        onClick={() => onEditTransaction(tx)}
                        title="Editar lançamento"
                        className="p-1.5 rounded-lg text-ink-muted opacity-0 group-hover:opacity-100 hover:text-ink-primary hover:bg-surface-subtle transition-all cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN (35% -> 4 cols) */}
        <div className="lg:col-span-4 space-y-6">
          {/* Upcoming Scheduled Commitments */}
          <section className="rounded-2xl bg-surface border border-hairline p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-primary">
                Próximos compromissos
                <InfoTooltip metricKey="upcomingCommitments" />
              </h2>
              <span className="text-[11px] text-ink-muted">30 dias</span>
            </div>

            <div className="divide-y divide-hairline">
              {upcomingEvents.map((ev, idx) => (
                <div
                  key={`${ev.date}-${idx}`}
                  className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-ink-primary truncate">{ev.description}</p>
                    <p className="text-[11px] text-ink-muted mt-0.5">
                      {formatDateBR(ev.date)} ·{' '}
                      {ev.source === 'card_bill'
                        ? 'Fatura cartão'
                        : ev.source === 'recurring'
                          ? 'Recorrente'
                          : 'Agendado'}
                    </p>
                  </div>
                  <Money
                    value={ev.amount}
                    showSign={ev.amount >= 0}
                    size="sm"
                    className={`shrink-0 font-semibold ${
                      ev.amount >= 0 ? 'text-positive' : 'text-ink-primary'
                    }`}
                  />
                </div>
              ))}
            </div>
          </section>

          {/* Minimalist Horizontal Category Bars */}
          <section className="rounded-2xl bg-surface border border-hairline p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-primary">
                Despesas do mês
                <InfoTooltip metricKey="monthlyExpensesByCategory" />
              </h2>
              <button
                onClick={() => onNavigate('planning')}
                className="text-xs text-ink-secondary hover:text-ink-primary transition-colors cursor-pointer"
              >
                Orçamentos
              </button>
            </div>

            {categoryBreakdown.items.length === 0 ? (
              <p className="text-xs text-ink-muted py-6 text-center">Sem despesas no mês atual</p>
            ) : (
              <div className="space-y-4">
                {categoryBreakdown.items.slice(0, 6).map((cat) => (
                  <div key={cat.id} className="space-y-1.5">
                    <div className="flex items-baseline justify-between text-xs gap-2">
                      <span className="text-ink-secondary font-medium truncate">{cat.name}</span>
                      <span className="inline-flex items-baseline shrink-0">
                        <Money value={cat.value} size="sm" className="text-ink-primary font-semibold" />
                        <span className="text-[10px] font-normal text-ink-muted ml-1.5 tabular-nums">
                          {Math.round(cat.share)}%
                        </span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-surface-subtle overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.max(4, cat.share)}%`,
                          backgroundColor: cat.color,
                          opacity: 0.78,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
