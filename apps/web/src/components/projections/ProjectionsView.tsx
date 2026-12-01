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
import { Check, RotateCcw, X } from 'lucide-react';
import { useFinance } from '../../store/FinanceContext';
import {
  DEFAULT_SCENARIO,
  generateLongTermProjection,
  generateShortTermProjection,
} from '../../engine/projections';
import { formatBRL, formatDateBR } from '../../engine/formatters';
import { ScenarioConfig } from '../../types/finance';
import { Money } from '../ui/Money';

type HorizonMode = 'short' | 'long';

export const ProjectionsView: React.FC = () => {
  const { state, setSafetyThreshold, savedScenarios, saveScenario, deleteSavedScenario } =
    useFinance();
  const [mode, setMode] = useState<HorizonMode>('long');
  const [shortDays, setShortDays] = useState<30 | 60 | 90>(90);
  const [longMonths, setLongMonths] = useState<12 | 24 | 36 | 60>(36);
  const [activePreset, setActivePreset] = useState<string>('reset');
  const [savingScenario, setSavingScenario] = useState(false);
  const [scenarioTitle, setScenarioTitle] = useState('');
  const [scenario, setScenario] = useState<ScenarioConfig>({
    ...DEFAULT_SCENARIO,
    safetyThreshold: state.safetyThreshold,
  });

  const shortData = useMemo(
    () => generateShortTermProjection(state, shortDays, scenario),
    [state, shortDays, scenario]
  );

  const longData = useMemo(
    () => generateLongTermProjection(state, longMonths, scenario),
    [state, longMonths, scenario]
  );

  const shortSummary = useMemo(() => {
    const last = shortData[shortData.length - 1];
    const minBase = shortData.reduce(
      (m, p) => (p.baselineBalance < m.baselineBalance ? p : m),
      shortData[0]
    );
    const minScen = shortData.reduce(
      (m, p) => (p.scenarioBalance < m.scenarioBalance ? p : m),
      shortData[0]
    );
    return {
      endBase: last?.baselineBalance || 0,
      endScen: last?.scenarioBalance || 0,
      delta: (last?.scenarioBalance || 0) - (last?.baselineBalance || 0),
      minBase,
      minScen,
    };
  }, [shortData]);

  const longSummary = useMemo(() => {
    const last = longData[longData.length - 1];
    return {
      endBaseNW: last?.baselineNetWorth || 0,
      endScenNW: last?.scenarioNetWorth || 0,
      deltaNW: (last?.scenarioNetWorth || 0) - (last?.baselineNetWorth || 0),
      endScenInv: last?.scenarioInvestments || 0,
    };
  }, [longData]);

  const traceableDays = useMemo(() => {
    return shortData.filter((d) => d.events.length > 0).slice(0, 8);
  }, [shortData]);

  const applyPreset = (preset: 'optimistic' | 'frugal' | 'stress' | 'purchase' | 'reset') => {
    setActivePreset(preset);
    if (preset === 'reset') {
      setScenario({ ...DEFAULT_SCENARIO, safetyThreshold: state.safetyThreshold });
      return;
    }
    if (preset === 'optimistic') {
      setScenario({
        ...DEFAULT_SCENARIO,
        name: 'Aceleração patrimonial',
        incomeDeltaPercent: 15,
        variableExpenseCutPercent: 10,
        extraMonthlyInvestment: 1000,
        annualInvestmentReturn: 12.5,
      });
    } else if (preset === 'frugal') {
      setScenario({
        ...DEFAULT_SCENARIO,
        name: 'Corte de gastos',
        variableExpenseCutPercent: 25,
        extraMonthlyInvestment: 1200,
        annualInvestmentReturn: 11.25,
      });
    } else if (preset === 'stress') {
      setScenario({
        ...DEFAULT_SCENARIO,
        name: '3 meses sem renda',
        incomePauseMonths: 3,
        variableExpenseCutPercent: 20,
      });
    } else if (preset === 'purchase') {
      setScenario({
        ...DEFAULT_SCENARIO,
        name: 'Grande compra (-15k)',
        oneTimeEventAmount: -15000,
        oneTimeEventMonthOffset: 2,
        oneTimeEventLabel: 'Compra extraordinária',
      });
    }
  };

  return (
    <div className="space-y-7">
      {/* Header + Horizon Controls */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#18181B]">
            Projeções e simulador de cenários
          </h1>
          <p className="text-xs text-[#63636B] mt-1">
            Compare sua trajetória base com hipóteses futuras sem alterar seus dados reais
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-[#EFEFEA] p-1">
            <button
              onClick={() => setMode('short')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                mode === 'short' ? 'bg-white text-[#18181B] shadow-xs' : 'text-[#63636B] hover:text-[#18181B]'
              }`}
            >
              Curto prazo (diário)
            </button>
            <button
              onClick={() => setMode('long')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                mode === 'long' ? 'bg-white text-[#18181B] shadow-xs' : 'text-[#63636B] hover:text-[#18181B]'
              }`}
            >
              Longo prazo (patrimônio)
            </button>
          </div>

          <div className="inline-flex rounded-lg bg-[#EFEFEA] p-1">
            {mode === 'short'
              ? ([30, 60, 90] as const).map((d) => (
                  <button
                    key={d}
                    onClick={() => setShortDays(d)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                      shortDays === d ? 'bg-white text-[#18181B] shadow-xs' : 'text-[#63636B]'
                    }`}
                  >
                    {d}d
                  </button>
                ))
              : ([12, 24, 36, 60] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => setLongMonths(m)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                      longMonths === m ? 'bg-white text-[#18181B] shadow-xs' : 'text-[#63636B]'
                    }`}
                  >
                    {m === 60 ? '5 anos' : `${m}m`}
                  </button>
                ))}
          </div>
        </div>
      </div>

      {/* Subtle Preset Chips */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-[#94949C] mr-1">Cenários rápidos:</span>
        {[
          { id: 'optimistic', label: 'Aceleração patrimonial' },
          { id: 'frugal', label: 'Corte de gastos (-25%)' },
          { id: 'stress', label: 'Estresse: 3 meses sem renda' },
          { id: 'purchase', label: 'Grande compra (-R$ 15 mil)' },
        ].map((p) => (
          <button
            key={p.id}
            onClick={() => applyPreset(p.id as 'optimistic' | 'frugal' | 'stress' | 'purchase')}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
              activePreset === p.id
                ? 'bg-[#1F2937] text-white border-[#1F2937]'
                : 'bg-white text-[#3F3F46] border-[#E5E5E0] hover:border-[#C8C8C0]'
            }`}
          >
            {p.label}
          </button>
        ))}
        {activePreset !== 'reset' && (
          <button
            onClick={() => applyPreset('reset')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#63636B] hover:text-[#18181B] cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" /> Limpar
          </button>
        )}
        {savingScenario ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (scenarioTitle.trim()) {
                const { id: _id, ...rest } = scenario;
                void saveScenario({ ...rest, name: scenarioTitle.trim() });
              }
              setSavingScenario(false);
              setScenarioTitle('');
            }}
            className="ml-auto flex items-center gap-1.5"
          >
            <input
              autoFocus
              type="text"
              placeholder="Nome do cenário"
              value={scenarioTitle}
              onChange={(e) => setScenarioTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setSavingScenario(false);
              }}
              className="w-44 px-3 py-1.5 rounded-lg bg-white border border-[#2B5F8A] text-xs text-[#18181B] outline-none"
            />
            <button
              type="submit"
              className="p-1.5 rounded-lg bg-[#1F2937] hover:bg-[#111827] text-white cursor-pointer"
              title="Confirmar"
            >
              <Check className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setSavingScenario(false)}
              className="p-1.5 rounded-lg text-[#63636B] hover:bg-[#EFEFEA] cursor-pointer"
              title="Cancelar"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </form>
        ) : (
          <button
            onClick={() => {
              setScenarioTitle(scenario.name);
              setSavingScenario(true);
            }}
            className="ml-auto px-3 py-1.5 rounded-lg bg-[#F2F2EE] hover:bg-[#E7E7E2] text-[#18181B] text-xs font-medium cursor-pointer"
          >
            Salvar cenário
          </button>
        )}
      </div>

      {savedScenarios.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-[#94949C]">Salvos:</span>
          {savedScenarios.map((sc) => (
            <div
              key={sc.id}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EEF4F9] border border-[#D3E2EE] text-xs text-[#2B5F8A]"
            >
              <button
                onClick={() => {
                  setActivePreset(sc.id);
                  setScenario(sc);
                }}
                className="font-medium cursor-pointer"
              >
                {sc.name}
              </button>
              <button
                onClick={() => void deleteSavedScenario(sc.id)}
                className="text-[#63636B] hover:text-[#B4433B] cursor-pointer"
                title="Excluir cenário"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Unified Summary Bar */}
      <div className="rounded-2xl bg-white border border-[#EAEAE6] p-5 grid grid-cols-1 sm:grid-cols-3 gap-5 sm:gap-0 sm:divide-x sm:divide-[#EAEAE6]">
        {mode === 'short' ? (
          <>
            <div className="sm:pr-6">
              <p className="text-xs text-[#63636B]">Saldo base em {shortDays} dias</p>
              <div className="mt-1">
                <Money value={shortSummary.endBase} size="lg" className="text-[#18181B]" />
              </div>
              <p className="text-[11px] text-[#94949C] mt-1">
                Mínimo: {formatBRL(shortSummary.minBase?.baselineBalance || 0)} em{' '}
                {shortSummary.minBase ? formatDateBR(shortSummary.minBase.date) : '—'}
              </p>
            </div>
            <div className="sm:px-6">
              <p className="text-xs text-[#2B5F8A] font-medium">Saldo simulado em {shortDays} dias</p>
              <div className="mt-1">
                <Money value={shortSummary.endScen} size="lg" className="text-[#2B5F8A]" />
              </div>
              <p className="text-[11px] text-[#94949C] mt-1">
                Mínimo: {formatBRL(shortSummary.minScen?.scenarioBalance || 0)} em{' '}
                {shortSummary.minScen ? formatDateBR(shortSummary.minScen.date) : '—'}
              </p>
            </div>
            <div className="sm:pl-6">
              <p className="text-xs text-[#63636B]">Diferença do cenário</p>
              <div className="mt-1">
                <Money
                  value={shortSummary.delta}
                  size="lg"
                  showSign
                  className={shortSummary.delta >= 0 ? 'text-[#1F6E52]' : 'text-[#B4433B]'}
                />
              </div>
              <p className="text-[11px] text-[#94949C] mt-1">Impacto líquido no caixa</p>
            </div>
          </>
        ) : (
          <>
            <div className="sm:pr-6">
              <p className="text-xs text-[#63636B]">Patrimônio base em {longMonths} meses</p>
              <div className="mt-1">
                <Money value={longSummary.endBaseNW} size="lg" className="text-[#18181B]" />
              </div>
              <p className="text-[11px] text-[#94949C] mt-1">Mantendo hábitos e aportes atuais</p>
            </div>
            <div className="sm:px-6">
              <p className="text-xs text-[#2B5F8A] font-medium">
                Patrimônio simulado em {longMonths} meses
              </p>
              <div className="mt-1">
                <Money value={longSummary.endScenNW} size="lg" className="text-[#2B5F8A]" />
              </div>
              <p className="text-[11px] text-[#94949C] mt-1">
                Investimentos: {formatBRL(longSummary.endScenInv)}
              </p>
            </div>
            <div className="sm:pl-6">
              <p className="text-xs text-[#63636B]">Diferença vs. base</p>
              <div className="mt-1">
                <Money
                  value={longSummary.deltaNW}
                  size="lg"
                  showSign
                  className={longSummary.deltaNW >= 0 ? 'text-[#1F6E52]' : 'text-[#B4433B]'}
                />
              </div>
              <p className="text-[11px] text-[#94949C] mt-1">
                Rendimento de {scenario.annualInvestmentReturn.toFixed(1)}% a.a.
              </p>
            </div>
          </>
        )}
      </div>

      {/* Main Chart + Parameter Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 rounded-2xl bg-white border border-[#EAEAE6] p-6">
          <h2 className="text-sm font-semibold text-[#18181B]">
            {mode === 'short'
              ? `Evolução do saldo diário (${shortDays} dias)`
              : `Evolução do patrimônio líquido (${longMonths} meses)`}
          </h2>
          <p className="text-xs text-[#94949C] mt-0.5 mb-6">
            {mode === 'short'
              ? 'Linha tracejada ocre indica sua reserva mínima de segurança'
              : 'Considera inflação estimada, rendimento composto e faturas já parceladas'}
          </p>

          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              {mode === 'short' ? (
                <AreaChart data={shortData} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="scenSoftFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#2B5F8A" stopOpacity={0.12} />
                      <stop offset="100%" stopColor="#2B5F8A" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFEFEA" vertical={false} />
                  <XAxis
                    dataKey="label"
                    stroke="#94949C"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    interval={Math.floor(shortDays / 8)}
                  />
                  <YAxis
                    stroke="#94949C"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => formatBRL(v, true)}
                    width={64}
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
                      name === 'baselineBalance' ? 'Cenário base' : 'Cenário simulado',
                    ]}
                  />
                  <Legend
                    formatter={(v) => (v === 'baselineBalance' ? 'Cenário base' : 'Cenário simulado')}
                    wrapperStyle={{ fontSize: '12px', paddingTop: '12px' }}
                  />
                  <ReferenceLine y={state.safetyThreshold} stroke="#C49A52" strokeDasharray="4 4" />
                  <ReferenceLine y={0} stroke="#B4433B" strokeOpacity={0.4} />
                  <Area
                    type="monotone"
                    dataKey="baselineBalance"
                    stroke="#71717A"
                    strokeWidth={1.75}
                    fill="none"
                  />
                  <Area
                    type="monotone"
                    dataKey="scenarioBalance"
                    stroke="#2B5F8A"
                    strokeWidth={2.25}
                    fill="url(#scenSoftFill)"
                  />
                </AreaChart>
              ) : (
                <AreaChart data={longData} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="nwSoftFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#2B5F8A" stopOpacity={0.12} />
                      <stop offset="100%" stopColor="#2B5F8A" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFEFEA" vertical={false} />
                  <XAxis
                    dataKey="label"
                    stroke="#94949C"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    interval={Math.max(1, Math.floor(longMonths / 8))}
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
                      name === 'baselineNetWorth' ? 'Patrimônio base' : 'Patrimônio simulado',
                    ]}
                  />
                  <Legend
                    formatter={(v) =>
                      v === 'baselineNetWorth' ? 'Patrimônio base' : 'Patrimônio simulado'
                    }
                    wrapperStyle={{ fontSize: '12px', paddingTop: '12px' }}
                  />
                  <Area
                    type="monotone"
                    dataKey="baselineNetWorth"
                    stroke="#71717A"
                    strokeWidth={1.75}
                    fill="none"
                  />
                  <Area
                    type="monotone"
                    dataKey="scenarioNetWorth"
                    stroke="#2B5F8A"
                    strokeWidth={2.25}
                    fill="url(#nwSoftFill)"
                  />
                </AreaChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>

        {/* Calm Parameter Controls */}
        <div className="lg:col-span-4 rounded-2xl bg-white border border-[#EAEAE6] p-5 space-y-5">
          <div className="border-b border-[#EFEFEA] pb-3">
            <h3 className="text-sm font-semibold text-[#18181B]">Ajustes de simulação</h3>
            <p className="text-[11px] text-[#94949C] mt-0.5">Arraste para testar hipóteses</p>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-[#3F3F46]">Variação de renda</span>
                <span className="font-semibold text-[#18181B] tabular-nums">
                  {scenario.incomeDeltaPercent > 0 ? '+' : ''}
                  {scenario.incomeDeltaPercent}%
                </span>
              </div>
              <input
                type="range"
                min={-50}
                max={60}
                step={5}
                value={scenario.incomeDeltaPercent}
                onChange={(e) => {
                  setActivePreset('custom');
                  setScenario((s) => ({ ...s, incomeDeltaPercent: Number(e.target.value) }));
                }}
                className="w-full cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-[#3F3F46]">Redução de gastos variáveis</span>
                <span className="font-semibold text-[#1F6E52] tabular-nums">
                  −{scenario.variableExpenseCutPercent}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={50}
                step={5}
                value={scenario.variableExpenseCutPercent}
                onChange={(e) => {
                  setActivePreset('custom');
                  setScenario((s) => ({ ...s, variableExpenseCutPercent: Number(e.target.value) }));
                }}
                className="w-full cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-[#3F3F46]">Aporte extra mensal</span>
                <span className="font-semibold text-[#2B5F8A] tabular-nums">
                  +{formatBRL(scenario.extraMonthlyInvestment)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={5000}
                step={250}
                value={scenario.extraMonthlyInvestment}
                onChange={(e) => {
                  setActivePreset('custom');
                  setScenario((s) => ({ ...s, extraMonthlyInvestment: Number(e.target.value) }));
                }}
                className="w-full cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-[#3F3F46]">Rendimento anual</span>
                <span className="font-semibold text-[#18181B] tabular-nums">
                  {scenario.annualInvestmentReturn.toFixed(2)}% a.a.
                </span>
              </div>
              <input
                type="range"
                min={4}
                max={18}
                step={0.25}
                value={scenario.annualInvestmentReturn}
                onChange={(e) => {
                  setActivePreset('custom');
                  setScenario((s) => ({ ...s, annualInvestmentReturn: Number(e.target.value) }));
                }}
                className="w-full cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-[#3F3F46]">Meses sem renda (estresse)</span>
                <span className="font-semibold text-[#B4433B] tabular-nums">
                  {scenario.incomePauseMonths} {scenario.incomePauseMonths === 1 ? 'mês' : 'meses'}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={6}
                step={1}
                value={scenario.incomePauseMonths}
                onChange={(e) => {
                  setActivePreset('custom');
                  setScenario((s) => ({ ...s, incomePauseMonths: Number(e.target.value) }));
                }}
                className="w-full cursor-pointer"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-[#EFEFEA] space-y-2">
            <label className="block text-xs text-[#3F3F46]">
              Evento único (ex: −15000 compra / +10000 bônus)
            </label>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                step={500}
                value={scenario.oneTimeEventAmount}
                onChange={(e) => {
                  setActivePreset('custom');
                  setScenario((s) => ({ ...s, oneTimeEventAmount: Number(e.target.value) || 0 }));
                }}
                className="px-3 py-1.5 rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] text-xs text-[#18181B] tabular-nums outline-none"
              />
              <select
                value={scenario.oneTimeEventMonthOffset}
                onChange={(e) =>
                  setScenario((s) => ({ ...s, oneTimeEventMonthOffset: Number(e.target.value) }))
                }
                className="px-2.5 py-1.5 rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] text-xs text-[#18181B] outline-none"
              >
                {[1, 2, 3, 6, 12, 24].map((m) => (
                  <option key={m} value={m}>
                    No mês +{m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="pt-3 border-t border-[#EFEFEA]">
            <div className="flex justify-between text-xs mb-1.5">
              <span className="text-[#63636B]">Reserva mínima de alerta</span>
              <span className="font-semibold text-[#9A671A] tabular-nums">
                {formatBRL(state.safetyThreshold)}
              </span>
            </div>
            <input
              type="range"
              min={1000}
              max={20000}
              step={500}
              value={state.safetyThreshold}
              onChange={(e) => setSafetyThreshold(Number(e.target.value))}
              className="w-full cursor-pointer"
            />
          </div>
        </div>
      </div>

      {/* Traceability */}
      <section className="rounded-2xl bg-white border border-[#EAEAE6] p-6">
        <h3 className="text-sm font-semibold text-[#18181B] mb-4">
          Próximos eventos que impactam o saldo
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {traceableDays.map((day) => (
            <div
              key={day.date}
              className="p-3.5 rounded-xl bg-[#F8F8F6] border border-[#EFEFEA] flex items-start justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#18181B]">{formatDateBR(day.date)}</p>
                <div className="mt-1 space-y-0.5">
                  {day.events.map((ev, i) => (
                    <p key={i} className="text-xs text-[#63636B] truncate">
                      {ev.description} ·{' '}
                      <span
                        className={`font-medium tabular-nums ${
                          ev.amount >= 0 ? 'text-[#1F6E52]' : 'text-[#18181B]'
                        }`}
                      >
                        {ev.amount >= 0 ? '+' : '−'}
                        {formatBRL(Math.abs(ev.amount))}
                      </span>
                    </p>
                  ))}
                </div>
              </div>
              <div className="text-right shrink-0">
                <span className="text-[10px] text-[#94949C] block">Saldo após</span>
                <span className="text-xs font-semibold text-[#18181B] tabular-nums">
                  {formatBRL(day.scenarioBalance)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
