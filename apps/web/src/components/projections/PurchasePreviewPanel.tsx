import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, CheckCircle2, CreditCard, Landmark, RotateCcw, ShieldAlert } from 'lucide-react';
import { useFinance } from '../../store/FinanceContext';
import { simulatePurchaseProjection } from '../../engine/projections';
import { formatBRL, formatMonthLabel, toISODate } from '../../engine/formatters';
import { PurchasePaymentMethod } from '../../types/finance';
import { Money } from '../ui/Money';

interface PurchasePreviewPanelProps {
  horizonMonths: 3 | 6 | 12;
  onHorizonChange: (months: 3 | 6 | 12) => void;
}

export const PurchasePreviewPanel: React.FC<PurchasePreviewPanelProps> = ({
  horizonMonths,
  onHorizonChange,
}) => {
  const { state } = useFinance();

  const liquidAccounts = useMemo(
    () => state.accounts.filter((a) => a.type !== 'debt'),
    [state.accounts]
  );

  const defaultPaymentMethod: PurchasePaymentMethod =
    state.creditCards.length > 0 ? 'credit_card' : 'account';

  const [description, setDescription] = useState('Nova compra');
  const [amountInput, setAmountInput] = useState('2500');
  const [purchaseDate, setPurchaseDate] = useState(() => toISODate(new Date()));
  const [paymentMethod, setPaymentMethod] = useState<PurchasePaymentMethod>(defaultPaymentMethod);
  const [accountId, setAccountId] = useState(() => liquidAccounts[0]?.id || state.accounts[0]?.id || '');
  const [creditCardId, setCreditCardId] = useState(() => state.creditCards[0]?.id || '');
  const [installmentsInput, setInstallmentsInput] = useState('6');

  const resolvedAccountId =
    accountId && state.accounts.some((a) => a.id === accountId)
      ? accountId
      : liquidAccounts[0]?.id || state.accounts[0]?.id || '';

  const resolvedCardId =
    creditCardId && state.creditCards.some((c) => c.id === creditCardId)
      ? creditCardId
      : state.creditCards[0]?.id || '';

  const parsedAmount = useMemo(() => {
    const normalized = amountInput.replace(/\./g, '').replace(',', '.').trim();
    const n = Number(normalized);
    return Number.isFinite(n) ? n : NaN;
  }, [amountInput]);

  const parsedInstallments = useMemo(() => {
    if (paymentMethod === 'account') return 1;
    const n = Number(installmentsInput);
    return Number.isInteger(n) ? n : NaN;
  }, [installmentsInput, paymentMethod]);

  const fieldErrors = useMemo(() => {
    const errs: Record<string, string> = {};
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      errs.amount = 'Informe um valor maior que zero.';
    }
    if (paymentMethod === 'credit_card') {
      if (!resolvedCardId) {
        errs.creditCardId = 'Cadastre um cartão de crédito para simular parcelamentos.';
      }
      if (!Number.isInteger(parsedInstallments) || parsedInstallments < 1 || parsedInstallments > 48) {
        errs.installments = 'Informe entre 1 e 48 parcelas.';
      }
    } else if (!resolvedAccountId) {
      errs.accountId = 'Cadastre uma conta bancária para simular compras à vista.';
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(purchaseDate)) {
      errs.purchaseDate = 'Selecione uma data válida.';
    }
    return errs;
  }, [parsedAmount, paymentMethod, resolvedCardId, resolvedAccountId, parsedInstallments, purchaseDate]);

  const simulation = useMemo(() => {
    if (Object.keys(fieldErrors).length > 0) return null;
    try {
      return simulatePurchaseProjection(state, {
        description: description.trim() || 'Compra simulada',
        amount: parsedAmount,
        purchaseDate,
        paymentMethod,
        accountId: paymentMethod === 'account' ? resolvedAccountId : undefined,
        creditCardId: paymentMethod === 'credit_card' ? resolvedCardId : undefined,
        installments: parsedInstallments,
        months: horizonMonths,
      });
    } catch {
      return null;
    }
  }, [
    state,
    fieldErrors,
    description,
    parsedAmount,
    purchaseDate,
    paymentMethod,
    resolvedAccountId,
    resolvedCardId,
    parsedInstallments,
    horizonMonths,
  ]);

  const handleReset = () => {
    setDescription('Nova compra');
    setAmountInput('2500');
    setPurchaseDate(toISODate(new Date()));
    setPaymentMethod(state.creditCards.length > 0 ? 'credit_card' : 'account');
    setInstallmentsInput('6');
    onHorizonChange(6);
  };

  return (
    <div className="space-y-6">
      {/* Read-only notice + quick reset */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-projection-bg border border-projection-border px-4 py-2.5">
        <p className="text-xs text-projection">
          <span className="font-semibold">Simulação efêmera (Posso Comprar?):</span> teste o impacto de uma
          compra à vista ou parcelada nos próximos meses sem gravar nenhum dado real.
        </p>
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-projection hover:underline cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Redefinir
        </button>
      </div>

      {/* Verdict Banner */}
      {simulation && (
        <div
          className={`rounded-2xl border p-4 flex items-start gap-3 ${
            simulation.status === 'danger'
              ? 'bg-negative-bg border-negative/30 text-negative'
              : simulation.status === 'warning'
                ? 'bg-warning-bg border-warning/30 text-warning'
                : 'bg-positive-bg border-positive/30 text-positive'
          }`}
        >
          {simulation.status === 'danger' ? (
            <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" />
          ) : simulation.status === 'warning' ? (
            <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
          )}
          <div className="min-w-0 text-xs space-y-1">
            <p className="font-semibold text-sm">
              {simulation.status === 'danger'
                ? `Atenção: saldo projetado fica negativo em ${formatMonthLabel(simulation.firstNegativeMonth!)}`
                : simulation.status === 'warning'
                  ? simulation.creditCardImpact?.exceedsLimit
                    ? 'Atenção: compra ultrapassa o limite disponível do cartão'
                    : `Atenção: saldo fica abaixo da reserva mínima em ${formatMonthLabel(simulation.firstBelowSafetyMonth!)}`
                  : 'Compra compatível com sua reserva mínima e fluxo previsto'}
            </p>
            <p className="opacity-90">
              Menor saldo previsto:{' '}
              <span className="font-semibold tabular-nums">
                {formatBRL(simulation.minSimulatedBalance)}
              </span>{' '}
              em {formatMonthLabel(simulation.minSimulatedMonth)} (reserva mínima:{' '}
              {formatBRL(simulation.safetyThreshold)}).
              {simulation.creditCardImpact?.exceedsLimit && (
                <>
                  {' '}
                  Limite excedido em{' '}
                  <span className="font-semibold tabular-nums">
                    {formatBRL(Math.abs(simulation.creditCardImpact.availableLimitAfter))}
                  </span>
                  .
                </>
              )}
            </p>
          </div>
        </div>
      )}

      {/* Unified Summary Bar */}
      {simulation && (
        <div className="rounded-2xl bg-surface border border-hairline p-5 grid grid-cols-1 sm:grid-cols-3 gap-5 sm:gap-0 sm:divide-x sm:divide-hairline">
          <div className="sm:pr-6">
            <p className="text-xs text-ink-secondary">Menor saldo previsto</p>
            <div className="mt-1">
              <Money
                value={simulation.minSimulatedBalance}
                size="lg"
                className={
                  simulation.minSimulatedBalance < 0
                    ? 'text-negative'
                    : simulation.minSimulatedBalance < simulation.safetyThreshold
                      ? 'text-warning'
                      : 'text-ink-primary'
                }
              />
            </div>
            <p className="text-[11px] text-ink-muted mt-1">
              Em {formatMonthLabel(simulation.minSimulatedMonth)} · Base:{' '}
              {formatBRL(simulation.minBaselineBalance)}
            </p>
          </div>

          <div className="sm:px-6">
            <p className="text-xs text-projection font-medium">
              Saldo com a compra em {horizonMonths} meses
            </p>
            <div className="mt-1">
              <Money value={simulation.endingSimulatedBalance} size="lg" className="text-projection" />
            </div>
            <p className="text-[11px] text-ink-muted mt-1">
              Cenário base: {formatBRL(simulation.endingBaselineBalance)}
            </p>
          </div>

          <div className="sm:pl-6">
            <p className="text-xs text-ink-secondary">Delta acumulado ({horizonMonths}m)</p>
            <div className="mt-1">
              <Money
                value={simulation.finalDelta}
                size="lg"
                showSign
                className={simulation.finalDelta >= 0 ? 'text-positive' : 'text-negative'}
              />
            </div>
            <p className="text-[11px] text-ink-muted mt-1">
              {simulation.creditCardImpact
                ? `Limite disponível após: ${formatBRL(simulation.creditCardImpact.availableLimitAfter)}`
                : 'Impacto líquido no caixa'}
            </p>
          </div>
        </div>
      )}

      {/* Form + Chart Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form Panel */}
        <div className="lg:col-span-4 rounded-2xl bg-surface border border-hairline p-6 space-y-4">
          <div className="border-b border-hairline pb-3">
            <h3 className="text-sm font-semibold text-ink-primary">Dados da possível compra</h3>
            <p className="text-[11px] text-ink-muted mt-0.5">
              Os cálculos atualizam instantaneamente em memória
            </p>
          </div>

          <div>
            <label
              htmlFor="preview-description"
              className="block text-xs font-medium text-ink-secondary mb-1"
            >
              Descrição
            </label>
            <input
              id="preview-description"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ex.: Notebook, viagem, geladeira"
              className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary placeholder-ink-muted outline-none transition-colors"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="preview-amount"
                className="block text-xs font-medium text-ink-secondary mb-1"
              >
                Valor (R$)
              </label>
              <input
                id="preview-amount"
                type="number"
                min={1}
                step="0.01"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className={`w-full px-3 py-2 rounded-lg bg-canvas border focus:bg-surface text-xs text-ink-primary tabular-nums outline-none transition-colors ${
                  fieldErrors.amount ? 'border-negative' : 'border-hairline focus:border-projection'
                }`}
              />
              {fieldErrors.amount && (
                <p className="text-[11px] text-negative mt-1">{fieldErrors.amount}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="preview-date"
                className="block text-xs font-medium text-ink-secondary mb-1"
              >
                Data prevista
              </label>
              <input
                id="preview-date"
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className={`w-full px-3 py-2 rounded-lg bg-canvas border focus:bg-surface text-xs text-ink-primary tabular-nums outline-none transition-colors ${
                  fieldErrors.purchaseDate ? 'border-negative' : 'border-hairline focus:border-projection'
                }`}
              />
              {fieldErrors.purchaseDate && (
                <p className="text-[11px] text-negative mt-1">{fieldErrors.purchaseDate}</p>
              )}
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-ink-secondary mb-1.5">
              Forma de pagamento
            </span>
            <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-surface-subtle p-1">
              <button
                type="button"
                onClick={() => setPaymentMethod('account')}
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  paymentMethod === 'account'
                    ? 'bg-surface text-ink-primary shadow-xs'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                <Landmark className="h-3.5 w-3.5" /> Conta à vista
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('credit_card')}
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  paymentMethod === 'credit_card'
                    ? 'bg-surface text-ink-primary shadow-xs'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                <CreditCard className="h-3.5 w-3.5" /> Cartão
              </button>
            </div>
          </div>

          {paymentMethod === 'account' ? (
            <div>
              <label
                htmlFor="preview-account"
                className="block text-xs font-medium text-ink-secondary mb-1"
              >
                Conta bancária
              </label>
              <select
                id="preview-account"
                value={resolvedAccountId}
                onChange={(e) => setAccountId(e.target.value)}
                className={`w-full px-3 py-2 rounded-lg bg-canvas border focus:bg-surface text-xs text-ink-primary outline-none transition-colors ${
                  fieldErrors.accountId ? 'border-negative' : 'border-hairline focus:border-projection'
                }`}
              >
                {liquidAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({formatBRL(acc.balance)})
                  </option>
                ))}
              </select>
              {fieldErrors.accountId && (
                <p className="text-[11px] text-negative mt-1">{fieldErrors.accountId}</p>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="preview-card"
                  className="block text-xs font-medium text-ink-secondary mb-1"
                >
                  Cartão de crédito
                </label>
                <select
                  id="preview-card"
                  value={resolvedCardId}
                  onChange={(e) => setCreditCardId(e.target.value)}
                  className={`w-full px-3 py-2 rounded-lg bg-canvas border focus:bg-surface text-xs text-ink-primary outline-none transition-colors ${
                    fieldErrors.creditCardId ? 'border-negative' : 'border-hairline focus:border-projection'
                  }`}
                >
                  {state.creditCards.map((card) => (
                    <option key={card.id} value={card.id}>
                      {card.name} (fecha dia {card.closingDay} · vence dia {card.dueDay})
                    </option>
                  ))}
                </select>
                {fieldErrors.creditCardId && (
                  <p className="text-[11px] text-negative mt-1">{fieldErrors.creditCardId}</p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="preview-installments"
                    className="text-xs font-medium text-ink-secondary"
                  >
                    Parcelas
                  </label>
                  <div className="flex items-center gap-1">
                    {[1, 3, 6, 10, 12].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setInstallmentsInput(String(n))}
                        className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                          parsedInstallments === n
                            ? 'bg-action-primary text-white'
                            : 'bg-surface-subtle text-ink-secondary hover:text-ink-primary'
                        }`}
                      >
                        {n}x
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  id="preview-installments"
                  type="number"
                  min={1}
                  max={48}
                  step={1}
                  value={installmentsInput}
                  onChange={(e) => setInstallmentsInput(e.target.value)}
                  className={`w-full px-3 py-2 rounded-lg bg-canvas border focus:bg-surface text-xs text-ink-primary tabular-nums outline-none transition-colors ${
                    fieldErrors.installments ? 'border-negative' : 'border-hairline focus:border-projection'
                  }`}
                />
                {fieldErrors.installments && (
                  <p className="text-[11px] text-negative mt-1">{fieldErrors.installments}</p>
                )}
              </div>
            </div>
          )}

          <div>
            <span className="block text-xs font-medium text-ink-secondary mb-1.5">
              Horizonte da projeção
            </span>
            <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-surface-subtle p-1">
              {([3, 6, 12] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onHorizonChange(m)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    horizonMonths === m
                      ? 'bg-surface text-ink-primary shadow-xs'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {m} meses
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Comparison Chart */}
        <div className="lg:col-span-8 rounded-2xl bg-surface border border-hairline p-6">
          <h2 className="text-sm font-semibold text-ink-primary">
            Cenário Base vs. Com a Compra ({horizonMonths} meses)
          </h2>
          <p className="text-xs text-ink-muted mt-0.5 mb-6">
            Linha tracejada ocre indica sua reserva mínima de segurança ({formatBRL(state.safetyThreshold)})
          </p>

          {simulation ? (
            <div className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={simulation.points} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="purchaseSimFill" x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="0%"
                        stopColor={simulation.goesNegative ? '#B4433B' : '#2B5F8A'}
                        stopOpacity={0.14}
                      />
                      <stop
                        offset="100%"
                        stopColor={simulation.goesNegative ? '#B4433B' : '#2B5F8A'}
                        stopOpacity={0}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EAEAE6" vertical={false} />
                  <XAxis
                    dataKey="label"
                    stroke="#94949C"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    stroke="#94949C"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => formatBRL(v, true)}
                    width={68}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#EAEAE6',
                      borderRadius: '10px',
                      boxShadow: '0 4px 16px rgba(0,0,0,0.06)',
                      fontSize: '12px',
                    }}
                    formatter={(val: number, name: string) => [
                      formatBRL(val),
                      name === 'baselineBalance' ? 'Cenário base' : 'Com a compra',
                    ]}
                  />
                  <Legend
                    formatter={(v) => (v === 'baselineBalance' ? 'Cenário base' : 'Com a compra')}
                    wrapperStyle={{ fontSize: '12px', paddingTop: '12px' }}
                  />
                  <ReferenceLine y={state.safetyThreshold} stroke="#9A671A" strokeDasharray="4 4" />
                  <ReferenceLine y={0} stroke="#B4433B" strokeOpacity={0.45} />
                  <Area
                    type="monotone"
                    dataKey="baselineBalance"
                    stroke="#63636B"
                    strokeWidth={1.75}
                    fill="none"
                  />
                  <Area
                    type="monotone"
                    dataKey="simulatedBalance"
                    stroke={simulation.goesNegative ? '#B4433B' : '#2B5F8A'}
                    strokeWidth={2.25}
                    fill="url(#purchaseSimFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-80 flex items-center justify-center text-xs text-ink-muted">
              Corrija os campos ao lado para visualizar a simulação.
            </div>
          )}
        </div>
      </div>

      {/* Credit Card Invoice & Limit Impact */}
      {simulation?.creditCardImpact && (
        <section className="rounded-2xl bg-surface border border-hairline p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-ink-primary">
                Impacto no cartão {simulation.creditCardImpact.creditCardName}
              </h3>
              <p className="text-xs text-ink-muted mt-0.5">
                Fecha dia {simulation.creditCardImpact.closingDay} · Vence dia{' '}
                {simulation.creditCardImpact.dueDay} · 1ª parcela na fatura de{' '}
                {formatMonthLabel(simulation.firstBillingMonth!)}
              </p>
            </div>
            <div className="text-right">
              <span className="text-[11px] text-ink-muted block">Limite disponível após compra</span>
              <Money
                value={simulation.creditCardImpact.availableLimitAfter}
                size="md"
                className={
                  simulation.creditCardImpact.exceedsLimit ? 'text-negative' : 'text-positive'
                }
              />
            </div>
          </div>

          {/* Limit Bar */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-[11px] text-ink-secondary tabular-nums">
              <span>
                Em uso: {formatBRL(simulation.creditCardImpact.usedLimitBefore)} →{' '}
                <strong className="text-ink-primary">
                  {formatBRL(simulation.creditCardImpact.usedLimitAfter)}
                </strong>
              </span>
              <span>Limite total: {formatBRL(simulation.creditCardImpact.limit)}</span>
            </div>
            <div className="h-2 rounded-full bg-surface-subtle overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  simulation.creditCardImpact.exceedsLimit ? 'bg-negative' : 'bg-projection'
                }`}
                style={{
                  width: `${Math.min(
                    100,
                    simulation.creditCardImpact.limit > 0
                      ? (simulation.creditCardImpact.usedLimitAfter /
                          simulation.creditCardImpact.limit) *
                          100
                      : 100
                  )}%`,
                }}
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-hairline text-left text-ink-muted">
                  <th className="py-2 pr-3 font-medium">Parcela</th>
                  <th className="py-2 px-3 font-medium">Fatura</th>
                  <th className="py-2 px-3 font-medium text-right">Valor da parcela</th>
                  <th className="py-2 px-3 font-medium text-right">Fatura base</th>
                  <th className="py-2 pl-3 font-medium text-right">Nova fatura projetada</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline tabular-nums">
                {simulation.creditCardImpact.installments.map((inst) => (
                  <tr key={inst.installmentNumber} className="hover:bg-canvas/70">
                    <td className="py-2.5 pr-3 text-ink-secondary">
                      {inst.installmentNumber}/{inst.totalInstallments}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-ink-primary">{inst.label}</td>
                    <td className="py-2.5 px-3 text-right text-projection font-medium">
                      +{formatBRL(inst.amount)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-ink-secondary">
                      {formatBRL(inst.baselineInvoice)}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-semibold text-ink-primary">
                      {formatBRL(inst.simulatedInvoice)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Month-by-Month Comparison Table */}
      {simulation && (
        <section className="rounded-2xl bg-surface border border-hairline p-6">
          <h3 className="text-sm font-semibold text-ink-primary mb-4">
            Comparativo mês a mês (Cenário Base vs. Com a Compra)
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-hairline text-left text-ink-muted">
                  <th className="py-2 pr-3 font-medium">Mês</th>
                  <th className="py-2 px-3 font-medium text-right">Saldo base</th>
                  <th className="py-2 px-3 font-medium text-right">Impacto no mês</th>
                  <th className="py-2 px-3 font-medium text-right">Saldo com a compra</th>
                  <th className="py-2 px-3 font-medium text-right">Delta acumulado</th>
                  <th className="py-2 pl-3 font-medium text-right">Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline tabular-nums">
                {simulation.points.map((pt) => (
                  <tr key={pt.month} className="hover:bg-canvas/70">
                    <td className="py-2.5 pr-3 font-medium text-ink-primary">{pt.label}</td>
                    <td className="py-2.5 px-3 text-right text-ink-secondary">
                      {formatBRL(pt.baselineBalance)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-ink-secondary">
                      {pt.monthlyPurchaseImpact > 0 ? `−${formatBRL(pt.monthlyPurchaseImpact)}` : '—'}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-semibold ${
                        pt.isNegative
                          ? 'text-negative'
                          : pt.isBelowSafetyThreshold
                            ? 'text-warning'
                            : 'text-ink-primary'
                      }`}
                    >
                      {formatBRL(pt.simulatedBalance)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-negative">
                      {pt.delta !== 0 ? formatBRL(pt.delta) : '—'}
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      {pt.isNegative ? (
                        <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium bg-negative-bg text-negative">
                          Saldo negativo
                        </span>
                      ) : pt.isBelowSafetyThreshold ? (
                        <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium bg-warning-bg text-warning">
                          Abaixo da reserva
                        </span>
                      ) : (
                        <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium bg-positive-bg text-positive">
                          Saudável
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
