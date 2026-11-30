import React, { useMemo } from 'react';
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
import { AlertCircle, ArrowRight } from 'lucide-react';
import { useFinance } from '../../store/FinanceContext';
import {
  computeFinancialSummary,
  DEFAULT_SCENARIO,
  generateShortTermProjection,
} from '../../engine/projections';
import { formatBRL, formatDateBR, formatPercent, getMonthKey } from '../../engine/formatters';
import { NavTab } from '../layout/Topbar';
import { Money } from '../ui/Money';

interface DashboardViewProps {
  onNavigate: (tab: NavTab) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ onNavigate }) => {
  const { state } = useFinance();

  const summary = useMemo(() => computeFinancialSummary(state), [state]);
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

  return (
    <div className="space-y-8">
      {/* Subtle Liquidity Alert */}
      {liquidityAlert && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#FBF6EC] border border-[#E9D8B4]">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 text-[#9A671A] shrink-0 mt-0.5" />
            <p className="text-xs text-[#6B4A14] leading-relaxed">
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
            className="shrink-0 text-xs font-medium text-[#7C5312] hover:text-[#4E3308] inline-flex items-center gap-1 cursor-pointer"
          >
            Simular ajustes <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* VERDICT ROW: Single Hero Anchor + Calm Supporting Strip */}
      <section className="rounded-2xl bg-white border border-[#EAEAE6] p-6 sm:p-7">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          {/* Primary Anchor */}
          <div>
            <p className="text-xs font-medium text-[#63636B]">Patrimônio líquido</p>
            <div className="mt-1.5">
              <Money value={summary.netWorth} size="hero" className="text-[#18181B]" />
            </div>
            <p className="text-xs text-[#94949C] mt-2">
              {formatBRL(summary.investedBalance)} investidos
              {summary.debtBalance > 0 && ` · ${formatBRL(summary.debtBalance)} em passivos`}
            </p>
          </div>

          {/* Supporting Inline Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 sm:gap-0 sm:divide-x sm:divide-[#EAEAE6] border-t lg:border-t-0 border-[#EFEFEA] pt-5 lg:pt-0">
            <div className="sm:px-6 first:sm:pl-0">
              <p className="text-[11px] font-medium text-[#63636B]">Livre para gastar</p>
              <div className="mt-1">
                <Money value={summary.safeToSpend} size="lg" className="text-[#18181B]" />
              </div>
              <p className="text-[11px] text-[#94949C] mt-0.5">
                Caixa: {formatBRL(summary.liquidBalance, true)}
              </p>
            </div>

            <div className="sm:px-6">
              <p className="text-[11px] font-medium text-[#63636B]">Fluxo do mês</p>
              <div className="mt-1">
                <Money
                  value={summary.monthCashFlow}
                  size="lg"
                  showSign
                  className={summary.monthCashFlow >= 0 ? 'text-[#1F6E52]' : 'text-[#B4433B]'}
                />
              </div>
              <p className="text-[11px] text-[#94949C] mt-0.5">
                Poupança de {formatPercent(summary.savingsRate, 0)}
              </p>
            </div>

            <div className="sm:pl-6">
              <p className="text-[11px] font-medium text-[#63636B]">Autonomia (Runway)</p>
              <p className="text-xl font-semibold tracking-tight text-[#18181B] tabular-nums mt-1">
                {summary.runwayDays}{' '}
                <span className="text-xs font-normal text-[#94949C]">dias</span>
              </p>
              <p className="text-[11px] text-[#94949C] mt-0.5">
                ≈ {(summary.runwayDays / 30).toFixed(1).replace('.', ',')} meses de reserva
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ASYMMETRIC WORKSPACE (65% Left / 35% Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN (65% -> 8 cols) */}
        <div className="lg:col-span-8 space-y-6">
          {/* 30-day Cash Flow Projection */}
          <section className="rounded-2xl bg-white border border-[#EAEAE6] p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6">
              <div>
                <h2 className="text-sm font-semibold text-[#18181B]">
                  Saldo líquido projetado · próximos 30 dias
                </h2>
                <p className="text-xs text-[#94949C] mt-0.5">
                  Considera contas fixas, faturas de cartão e média diária variável
                </p>
              </div>
              <button
                onClick={() => onNavigate('projections')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#2B5F8A] hover:text-[#1D4363] cursor-pointer self-start"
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
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFEFEA" vertical={false} />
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
                    stroke="#C49A52"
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

          {/* Clean Recent Activity Ledger */}
          <section className="rounded-2xl bg-white border border-[#EAEAE6] overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#EFEFEA]">
              <h2 className="text-sm font-semibold text-[#18181B]">Últimos lançamentos</h2>
              <button
                onClick={() => onNavigate('transactions')}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#63636B] hover:text-[#18181B] cursor-pointer"
              >
                Ver extrato completo <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="divide-y divide-[#F2F2EE]">
              {recentTxs.map((tx) => {
                const cat = state.categories.find((c) => c.id === tx.categoryId);
                return (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between px-6 py-3.5 hover:bg-[#FAF9F6] transition-colors"
                  >
                    <div className="min-w-0 pr-4">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-[#18181B] truncate">
                          {tx.description}
                        </p>
                        {tx.totalInstallments && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#F2F2EE] text-[#63636B] shrink-0">
                            {tx.installmentNumber}/{tx.totalInstallments}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#94949C] mt-0.5">
                        {formatDateBR(tx.date)} · {cat?.name || 'Geral'}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <Money
                        value={tx.type === 'income' ? tx.amount : -tx.amount}
                        showSign={tx.type === 'income'}
                        size="md"
                        className={tx.type === 'income' ? 'text-[#1F6E52]' : 'text-[#18181B]'}
                      />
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
          <section className="rounded-2xl bg-white border border-[#EAEAE6] p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-[#18181B]">Próximos compromissos</h2>
              <span className="text-[11px] text-[#94949C]">30 dias</span>
            </div>

            <div className="divide-y divide-[#F2F2EE]">
              {upcomingEvents.map((ev, idx) => (
                <div
                  key={`${ev.date}-${idx}`}
                  className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#18181B] truncate">{ev.description}</p>
                    <p className="text-[11px] text-[#94949C] mt-0.5">
                      {formatDateBR(ev.date)} ·{' '}
                      {ev.source === 'card_bill'
                        ? 'Fatura cartão'
                        : ev.source === 'recurring'
                          ? 'Recorrente'
                          : 'Agendado'}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-semibold tabular-nums shrink-0 ${
                      ev.amount >= 0 ? 'text-[#1F6E52]' : 'text-[#18181B]'
                    }`}
                  >
                    {ev.amount >= 0 ? '+' : '−'}
                    {formatBRL(Math.abs(ev.amount))}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* Minimalist Horizontal Category Bars (replaces loud donut chart) */}
          <section className="rounded-2xl bg-white border border-[#EAEAE6] p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-[#18181B]">Despesas do mês</h2>
              <button
                onClick={() => onNavigate('planning')}
                className="text-xs text-[#63636B] hover:text-[#18181B] cursor-pointer"
              >
                Orçamentos
              </button>
            </div>

            {categoryBreakdown.items.length === 0 ? (
              <p className="text-xs text-[#94949C] py-6 text-center">Sem despesas no mês atual</p>
            ) : (
              <div className="space-y-4">
                {categoryBreakdown.items.slice(0, 6).map((cat) => (
                  <div key={cat.id} className="space-y-1.5">
                    <div className="flex items-baseline justify-between text-xs">
                      <span className="text-[#3F3F46] font-medium truncate pr-2">{cat.name}</span>
                      <span className="tabular-nums text-[#18181B] font-semibold shrink-0">
                        {formatBRL(cat.value)}
                        <span className="text-[10px] font-normal text-[#94949C] ml-1.5">
                          {Math.round(cat.share)}%
                        </span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#F2F2EE] overflow-hidden">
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
