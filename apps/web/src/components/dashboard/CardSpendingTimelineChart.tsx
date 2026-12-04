import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, CreditCard as CardIcon } from 'lucide-react';
import {
  CardSpendingTimelineResult,
  CardTimelineMonthPoint,
  CardTimelineSeriesItem,
} from '../../engine/cardTimeline';
import { formatBRL } from '../../engine/formatters';
import { NavTab } from '../layout/Topbar';
import { InfoTooltip } from '../ui/InfoTooltip';

interface CardSpendingTimelineChartProps {
  timeline: CardSpendingTimelineResult;
  onNavigate: (tab: NavTab) => void;
}

interface ChartRow {
  month: string;
  label: string;
  point: CardTimelineMonthPoint;
  [seriesKey: string]: string | number | CardTimelineMonthPoint;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: ChartRow }>;
  cards: CardTimelineSeriesItem[];
}

const CardTimelineTooltip: React.FC<CustomTooltipProps> = ({ active, payload, cards }) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload?.point;
  if (!point) return null;

  const activeCards = cards
    .map((card) => ({
      card,
      value: point.byCard[card.id] ?? 0,
    }))
    .filter((entry) => entry.value > 0)
    .sort((a, b) => b.value - a.value);

  const badgeLabel = point.isCurrentMonth
    ? 'Mês atual'
    : point.isFutureMonth
      ? 'Projetado'
      : 'Anterior';

  return (
    <div className="min-w-[210px] rounded-xl bg-surface border border-hairline px-3.5 py-3 shadow-md text-xs">
      <div className="flex items-center justify-between gap-3 mb-2">
        <span className="font-semibold text-ink-primary">{point.fullLabel}</span>
        <span
          className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full ${
            point.isCurrentMonth
              ? 'bg-projection-bg text-projection'
              : 'bg-surface-subtle text-ink-muted'
          }`}
        >
          {badgeLabel}
        </span>
      </div>

      {activeCards.length === 0 ? (
        <p className="text-[11px] text-ink-muted py-1">Sem gastos em cartão neste mês</p>
      ) : (
        <div className="space-y-1.5">
          {activeCards.map(({ card, value }) => (
            <div key={card.id} className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-ink-secondary min-w-0">
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: card.color }}
                />
                <span className="truncate">{card.name}</span>
              </span>
              <span className="font-medium text-ink-primary tabular-nums shrink-0">
                {formatBRL(value)}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="mt-2 pt-2 border-t border-hairline flex items-center justify-between gap-4">
        <span className="font-medium text-ink-secondary">Total do mês</span>
        <span className="font-semibold text-ink-primary tabular-nums">
          {formatBRL(point.total)}
        </span>
      </div>
    </div>
  );
};

interface CustomXAxisTickProps {
  x?: number;
  y?: number;
  payload?: { value: string };
  currentLabel?: string;
}

const TimelineXAxisTick: React.FC<CustomXAxisTickProps> = ({
  x = 0,
  y = 0,
  payload,
  currentLabel,
}) => {
  const value = payload?.value ?? '';
  const isCurrent = value === currentLabel;

  return (
    <g transform={`translate(${x},${y})`}>
      <text
        x={0}
        y={0}
        dy={12}
        textAnchor="middle"
        fill={isCurrent ? '#18181B' : '#94949C'}
        fontSize={11}
        fontWeight={isCurrent ? 600 : 400}
      >
        {value}
      </text>
      {isCurrent && (
        <circle cx={0} cy={20} r={2} fill="#2B5F8A" />
      )}
    </g>
  );
};

export const CardSpendingTimelineChart: React.FC<CardSpendingTimelineChartProps> = ({
  timeline,
  onNavigate,
}) => {
  const { cards, points, hasAnySpending } = timeline;

  const currentPoint = useMemo(
    () => points.find((p) => p.isCurrentMonth),
    [points]
  );

  const chartData = useMemo<ChartRow[]>(() => {
    return points.map((point) => {
      const row: ChartRow = {
        month: point.month,
        label: point.label,
        point,
      };
      for (const card of cards) {
        row[`card_${card.id}`] = point.byCard[card.id] ?? 0;
      }
      return row;
    });
  }, [points, cards]);

  const hasCards = cards.length > 0;

  return (
    <section className="rounded-2xl bg-surface border border-hairline p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
        <div>
          <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-primary">
            Gastos em cartões · linha do tempo
            <InfoTooltip metricKey="cardSpendingTimeline" />
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Faturas mensais empilhadas por cartão (meses recentes, atual e projeção)
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('accounts')}
          className="inline-flex items-center gap-1 text-xs font-medium text-projection hover:opacity-80 cursor-pointer self-start"
        >
          Ver cartões <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {!hasCards ? (
        <div className="flex flex-col items-center justify-center text-center py-10 px-4 rounded-xl bg-canvas border border-hairline">
          <CardIcon className="h-6 w-6 text-ink-muted mb-2.5" />
          <p className="text-xs font-medium text-ink-primary">
            Nenhum cartão de crédito cadastrado
          </p>
          <p className="text-[11px] text-ink-muted mt-1 max-w-xs">
            Cadastre seus cartões para acompanhar a evolução mensal das faturas e parcelas empilhadas por cartão.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('accounts')}
            className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-projection hover:opacity-80 cursor-pointer"
          >
            Cadastrar cartão <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : !hasAnySpending ? (
        <div className="flex flex-col items-center justify-center text-center py-10 px-4 rounded-xl bg-canvas border border-hairline">
          <CardIcon className="h-6 w-6 text-ink-muted mb-2.5" />
          <p className="text-xs font-medium text-ink-primary">
            Sem gastos em cartão no período exibido
          </p>
          <p className="text-[11px] text-ink-muted mt-1 max-w-xs">
            Compras à vista, parcelamentos e assinaturas recorrentes vinculadas aos seus cartões aparecerão aqui.
          </p>
        </div>
      ) : (
        <>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 10, right: 8, left: 0, bottom: 8 }}
                barCategoryGap="24%"
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#EAEAE6" vertical={false} />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  interval={0}
                  tick={<TimelineXAxisTick currentLabel={currentPoint?.label} />}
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
                  cursor={{ fill: '#F2F2EE', opacity: 0.7 }}
                  content={<CardTimelineTooltip cards={cards} />}
                />
                {currentPoint && (
                  <ReferenceLine
                    x={currentPoint.label}
                    stroke="#2B5F8A"
                    strokeOpacity={0.35}
                    strokeDasharray="3 3"
                  />
                )}
                {cards.map((card, idx) => (
                  <Bar
                    key={card.id}
                    dataKey={`card_${card.id}`}
                    name={card.name}
                    stackId="cards"
                    fill={card.color}
                    stroke="#FFFFFF"
                    strokeWidth={1}
                    maxBarSize={42}
                    radius={idx === cards.length - 1 ? [3, 3, 0, 0] : [0, 0, 0, 0]}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Card Legend & Current Month Indicator */}
          <div className="mt-4 pt-3.5 border-t border-hairline flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              {cards.map((card) => (
                <div key={card.id} className="inline-flex items-center gap-1.5 text-xs text-ink-secondary">
                  <span
                    className="h-2.5 w-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: card.color }}
                  />
                  <span className="font-medium text-ink-primary">{card.name}</span>
                </div>
              ))}
            </div>
            {currentPoint && (
              <div className="inline-flex items-center gap-1.5 text-[11px] text-ink-muted tabular-nums">
                <span className="h-1.5 w-1.5 rounded-full bg-projection" />
                <span>
                  Mês atual ({currentPoint.label}):{' '}
                  <strong className="font-semibold text-ink-primary">
                    {formatBRL(currentPoint.total)}
                  </strong>
                </span>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
};
