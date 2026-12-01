import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  ToggleLeft,
  ToggleRight,
  X,
} from 'lucide-react';
import { useFinance } from '../../store/FinanceContext';
import {
  addMonthsToKey,
  formatBRL,
  formatDateBR,
  formatMonthFull,
  formatPercent,
  getMonthKey,
  toISODate,
} from '../../engine/formatters';
import { CategoryBucket, RecurrenceFrequency } from '../../types/finance';

const SOFT_COLORS = [
  '#475569',
  '#A37B4E',
  '#4E6E8A',
  '#A6544E',
  '#6E6282',
  '#8F6B7A',
  '#3A7268',
  '#2D6A54',
];

export const PlanningView: React.FC = () => {
  const {
    state,
    addCategory,
    deleteCategory,
    updateCategoryBudget,
    addRecurringRule,
    toggleRecurringRule,
    deleteRecurringRule,
    addGoal,
    updateGoalProgress,
    deleteGoal,
  } = useFinance();

  const [subTab, setSubTab] = useState<'budgets' | 'recurring' | 'goals'>('budgets');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getMonthKey(new Date()));
  const [showNewCatForm, setShowNewCatForm] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatBudget, setNewCatBudget] = useState('');
  const [newCatBucket, setNewCatBucket] = useState<Exclude<CategoryBucket, 'income'>>('essential');
  const [newCatColor, setNewCatColor] = useState(SOFT_COLORS[0]);
  const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null);
  const [editingBudgetVal, setEditingBudgetVal] = useState('');
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [editingGoalVal, setEditingGoalVal] = useState('');

  const [recDesc, setRecDesc] = useState('');
  const [recAmount, setRecAmount] = useState('');
  const [recType, setRecType] = useState<'income' | 'expense'>('expense');
  const [recDay, setRecDay] = useState('10');
  const [recFreq] = useState<RecurrenceFrequency>('monthly');
  const [recCat] = useState('cat_housing');

  const [goalName, setGoalName] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalCurrent, setGoalCurrent] = useState('');
  const [goalMonthly, setGoalMonthly] = useState('');
  const [goalDeadline] = useState('2027-12-31');

  const expenseCategories = useMemo(
    () => state.categories.filter((c) => c.type === 'expense'),
    [state.categories]
  );

  const spentByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of state.transactions) {
      if (tx.type !== 'expense') continue;
      const key = tx.creditCardId ? tx.billingMonth || tx.date.slice(0, 7) : tx.date.slice(0, 7);
      if (key !== selectedMonth) continue;
      map.set(tx.categoryId, (map.get(tx.categoryId) || 0) + tx.amount);
    }
    return map;
  }, [state.transactions, selectedMonth]);

  const monthIncome = useMemo(() => {
    return state.transactions
      .filter((t) => t.type === 'income' && t.date.slice(0, 7) === selectedMonth)
      .reduce((s, t) => s + t.amount, 0);
  }, [state.transactions, selectedMonth]);

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const budgetVal = parseFloat(newCatBudget.replace(',', '.')) || 0;
    if (!newCatName.trim()) return;
    addCategory({
      name: newCatName.trim(),
      type: 'expense',
      bucket: newCatBucket,
      monthlyBudget: Math.max(0, budgetVal),
      color: newCatColor,
      icon: 'Tag',
    });
    setNewCatName('');
    setNewCatBudget('');
    setShowNewCatForm(false);
  };

  const rule503020 = useMemo(() => {
    let essential = 0;
    let lifestyle = 0;
    let savings = 0;
    for (const cat of expenseCategories) {
      const spent = spentByCategory.get(cat.id) || 0;
      if (cat.bucket === 'essential') essential += spent;
      else if (cat.bucket === 'lifestyle') lifestyle += spent;
      else if (cat.bucket === 'savings') savings += spent;
    }
    const surplusSavings = Math.max(0, monthIncome - essential - lifestyle);
    const totalSavings = Math.max(savings, surplusSavings);
    const base = Math.max(1, monthIncome);
    return {
      essential,
      lifestyle,
      savings: totalSavings,
      essentialPct: (essential / base) * 100,
      lifestylePct: (lifestyle / base) * 100,
      savingsPct: (totalSavings / base) * 100,
    };
  }, [expenseCategories, spentByCategory, monthIncome]);

  const handleAddRecurring = (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseFloat(recAmount.replace(',', '.'));
    if (!recDesc.trim() || Number.isNaN(val) || val <= 0) return;
    addRecurringRule({
      description: recDesc.trim(),
      amount: val,
      type: recType,
      categoryId: recCat,
      accountId: state.accounts[0]?.id,
      frequency: recFreq,
      dayOfMonth: Math.min(28, Math.max(1, parseInt(recDay, 10) || 10)),
      startDate: toISODate(new Date()),
      active: true,
      isFixed: true,
    });
    setRecDesc('');
    setRecAmount('');
  };

  const handleAddGoal = (e: React.FormEvent) => {
    e.preventDefault();
    const target = parseFloat(goalTarget.replace(',', '.'));
    const curr = parseFloat(goalCurrent.replace(',', '.')) || 0;
    const monthly = parseFloat(goalMonthly.replace(',', '.')) || 0;
    if (!goalName.trim() || Number.isNaN(target) || target <= 0) return;
    addGoal({
      name: goalName.trim(),
      targetAmount: target,
      currentAmount: curr,
      monthlyContribution: monthly,
      deadline: goalDeadline,
      color: '#2B5F8A',
      priority: 'medium',
    });
    setGoalName('');
    setGoalTarget('');
    setGoalCurrent('');
    setGoalMonthly('');
  };

  return (
    <div className="space-y-6">
      {/* Header + Segmented Switch */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#18181B]">Planejamento</h1>
          <p className="text-xs text-[#63636B] mt-1">
            Orçamentos mensais, contas recorrentes que alimentam projeções e metas financeiras
          </p>
        </div>

        <div className="inline-flex rounded-lg bg-[#EFEFEA] p-1 self-start">
          {[
            { id: 'budgets', label: 'Orçamentos' },
            { id: 'recurring', label: `Recorrências (${state.recurringRules.length})` },
            { id: 'goals', label: `Metas (${state.goals.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSubTab(tab.id as typeof subTab)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                subTab === tab.id ? 'bg-white text-[#18181B] shadow-xs' : 'text-[#63636B]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* BUDGETS TAB */}
      {subTab === 'budgets' && (
        <div className="space-y-6">
          {/* Month Switcher + Custom Category Action */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2">
              <div className="inline-flex items-center rounded-lg bg-white border border-[#EAEAE6] p-0.5">
                <button
                  type="button"
                  onClick={() => setSelectedMonth((m) => addMonthsToKey(m, -1))}
                  className="p-1.5 rounded-md text-[#63636B] hover:text-[#18181B] hover:bg-[#F2F2EE] cursor-pointer"
                  title="Mês anterior"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="px-3 text-xs font-semibold text-[#18181B] min-w-32 text-center">
                  {formatMonthFull(selectedMonth)}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedMonth((m) => addMonthsToKey(m, 1))}
                  className="p-1.5 rounded-md text-[#63636B] hover:text-[#18181B] hover:bg-[#F2F2EE] cursor-pointer"
                  title="Próximo mês"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
              <span className="text-[11px] text-[#94949C]">
                Orçamento mensal · renova todo mês
              </span>
            </div>

            <button
              type="button"
              onClick={() => setShowNewCatForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-[#E5E5E0] hover:bg-[#F2F2EE] text-xs font-medium text-[#18181B] cursor-pointer self-start sm:self-auto"
            >
              <Plus className="h-3.5 w-3.5" />
              Nova categoria
            </button>
          </div>

          {showNewCatForm && (
            <form
              onSubmit={handleAddCategory}
              className="rounded-2xl bg-white border border-[#E5E5E0] p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[#18181B]">
                  Criar categoria de orçamento mensal
                </h3>
                <button
                  type="button"
                  onClick={() => setShowNewCatForm(false)}
                  className="p-1 rounded-md text-[#94949C] hover:text-[#18181B] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  autoFocus
                  required
                  placeholder="Nome (ex: Pets, Viagens, Cursos)"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  className="sm:col-span-2 px-3 py-2 rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] focus:border-[#2B5F8A] focus:bg-white text-xs text-[#18181B] outline-none"
                />
                <select
                  value={newCatBucket}
                  onChange={(e) =>
                    setNewCatBucket(e.target.value as Exclude<CategoryBucket, 'income'>)
                  }
                  className="px-3 py-2 rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] text-xs text-[#18181B] outline-none"
                >
                  <option value="essential">Essenciais (50%)</option>
                  <option value="lifestyle">Estilo de vida (30%)</option>
                  <option value="savings">Poupança & Metas (20%)</option>
                </select>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Teto mensal (R$)"
                  value={newCatBudget}
                  onChange={(e) => setNewCatBudget(e.target.value)}
                  className="px-3 py-2 rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] text-xs text-[#18181B] tabular-nums outline-none"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-[#63636B]">Cor:</span>
                  {SOFT_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setNewCatColor(color)}
                      className={`h-5 w-5 rounded-full cursor-pointer transition-transform ${
                        newCatColor === color ? 'ring-2 ring-offset-2 ring-[#1F2937] scale-110' : ''
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#1F2937] hover:bg-[#111827] text-white text-xs font-medium cursor-pointer"
                >
                  Criar categoria
                </button>
              </div>
            </form>
          )}

          {/* 50/30/20 Overview */}
          <section className="rounded-2xl bg-white border border-[#EAEAE6] p-6">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-sm font-semibold text-[#18181B]">
                Equilíbrio da renda · Regra 50 / 30 / 20
              </h2>
              <span className="text-xs text-[#63636B] tabular-nums">
                Receita do mês: <strong className="text-[#18181B]">{formatBRL(monthIncome)}</strong>
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:divide-x md:divide-[#EAEAE6]">
              {[
                {
                  title: 'Essenciais (meta ≤ 50%)',
                  value: rule503020.essential,
                  pct: rule503020.essentialPct,
                  barColor: '#475569',
                  ok: rule503020.essentialPct <= 55,
                },
                {
                  title: 'Estilo de vida (meta ≤ 30%)',
                  value: rule503020.lifestyle,
                  pct: rule503020.lifestylePct,
                  barColor: '#8F6B7A',
                  ok: rule503020.lifestylePct <= 30,
                },
                {
                  title: 'Poupança & metas (meta ≥ 20%)',
                  value: rule503020.savings,
                  pct: rule503020.savingsPct,
                  barColor: '#1F6E52',
                  ok: rule503020.savingsPct >= 20,
                },
              ].map((b, idx) => (
                <div key={b.title} className={idx > 0 ? 'md:pl-6' : ''}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-[#63636B]">{b.title}</span>
                    <span
                      className={`font-semibold tabular-nums ${
                        b.ok ? 'text-[#1F6E52]' : 'text-[#9A671A]'
                      }`}
                    >
                      {formatPercent(b.pct, 1)}
                    </span>
                  </div>
                  <p className="text-lg font-semibold text-[#18181B] tabular-nums">
                    {formatBRL(b.value)}
                  </p>
                  <div className="h-1.5 w-full rounded-full bg-[#EFEFEA] mt-2.5 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.min(100, b.pct)}%`,
                        backgroundColor: b.barColor,
                        opacity: 0.85,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Category Envelopes */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {expenseCategories.map((cat) => {
              const spent = spentByCategory.get(cat.id) || 0;
              const budget = cat.monthlyBudget || 0;
              const pct = budget > 0 ? (spent / budget) * 100 : 0;
              const over = budget > 0 && spent > budget;
              const warn = budget > 0 && pct >= 80 && !over;

              return (
                <div
                  key={cat.id}
                  className="rounded-2xl bg-white border border-[#EAEAE6] p-5 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full opacity-85"
                        style={{ backgroundColor: cat.color }}
                      />
                      <span className="text-sm font-medium text-[#18181B]">{cat.name}</span>
                      {over && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#FDF2F1] text-[#B4433B] font-medium">
                          Acima do teto
                        </span>
                      )}
                      {warn && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#FBF6EC] text-[#9A671A] font-medium">
                          Próximo ao limite
                        </span>
                      )}
                    </div>
                    {editingBudgetId === cat.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const num = parseFloat(editingBudgetVal.replace(',', '.'));
                          if (!Number.isNaN(num) && num >= 0) {
                            updateCategoryBudget(cat.id, num);
                          }
                          setEditingBudgetId(null);
                        }}
                        className="flex items-center gap-1.5"
                      >
                        <div className="relative">
                          <span className="text-[11px] text-[#94949C] absolute left-2 top-1/2 -translate-y-1/2">
                            R$
                          </span>
                          <input
                            autoFocus
                            type="number"
                            step="0.01"
                            min="0"
                            value={editingBudgetVal}
                            onChange={(e) => setEditingBudgetVal(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') setEditingBudgetId(null);
                            }}
                            className="w-28 pl-7 pr-2 py-1 rounded-lg bg-[#F8F8F6] border border-[#2B5F8A] text-xs text-[#18181B] tabular-nums outline-none"
                          />
                        </div>
                        <button
                          type="submit"
                          title="Salvar teto"
                          className="p-1.5 rounded-lg bg-[#1F2937] hover:bg-[#111827] text-white cursor-pointer"
                        >
                          <Check className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingBudgetId(null)}
                          title="Cancelar"
                          className="p-1.5 rounded-lg text-[#63636B] hover:bg-[#F2F2EE] cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => {
                            setEditingBudgetId(cat.id);
                            setEditingBudgetVal(String(budget));
                          }}
                          className="text-xs text-[#94949C] hover:text-[#18181B] cursor-pointer"
                        >
                          Editar teto
                        </button>
                        <button
                          onClick={() => deleteCategory(cat.id)}
                          title="Excluir categoria"
                          className="p-1 rounded-md text-[#94949C] opacity-40 hover:opacity-100 hover:text-[#B4433B] hover:bg-[#FDF2F1] transition-all cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex items-baseline justify-between text-xs tabular-nums">
                    <span className="text-[#18181B] font-semibold">{formatBRL(spent)}</span>
                    <span className="text-[#94949C]">
                      de {formatBRL(budget)} ({formatPercent(pct, 0)})
                    </span>
                  </div>

                  <div className="h-1.5 w-full rounded-full bg-[#EFEFEA] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        over ? 'bg-[#B4433B]' : warn ? 'bg-[#C49A52]' : 'bg-[#2B5F8A]'
                      }`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* RECURRING RULES TAB */}
      {subTab === 'recurring' && (
        <div className="space-y-5">
          <form
            onSubmit={handleAddRecurring}
            className="grid grid-cols-1 sm:grid-cols-6 gap-3 p-4 rounded-2xl bg-white border border-[#EAEAE6]"
          >
            <input
              required
              placeholder="Descrição (ex: Salário, Aluguel)"
              value={recDesc}
              onChange={(e) => setRecDesc(e.target.value)}
              className="sm:col-span-2 px-3 py-2 rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] text-xs text-[#18181B] outline-none"
            />
            <input
              required
              type="number"
              step="0.01"
              placeholder="Valor (R$)"
              value={recAmount}
              onChange={(e) => setRecAmount(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] text-xs text-[#18181B] tabular-nums outline-none"
            />
            <select
              value={recType}
              onChange={(e) => setRecType(e.target.value as 'income' | 'expense')}
              className="px-3 py-2 rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] text-xs text-[#18181B] outline-none"
            >
              <option value="expense">Despesa fixa</option>
              <option value="income">Receita recorrente</option>
            </select>
            <input
              type="number"
              min="1"
              max="28"
              placeholder="Dia do mês"
              value={recDay}
              onChange={(e) => setRecDay(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] text-xs text-[#18181B] outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#1F2937] hover:bg-[#111827] text-white text-xs font-medium cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Adicionar
            </button>
          </form>

          <div className="rounded-2xl bg-white border border-[#EAEAE6] divide-y divide-[#F2F2EE]">
            {state.recurringRules.map((rule) => {
              const cat = state.categories.find((c) => c.id === rule.categoryId);
              return (
                <div
                  key={rule.id}
                  className={`flex items-center justify-between px-6 py-4 transition-opacity ${
                    rule.active ? '' : 'opacity-45'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#18181B] truncate">{rule.description}</p>
                    <p className="text-xs text-[#94949C] mt-0.5">
                      Todo dia {rule.dayOfMonth} · {cat?.name || 'Geral'} ·{' '}
                      {rule.creditCardId ? 'Cartão de crédito' : 'Conta bancária'}
                    </p>
                  </div>
                  <div className="flex items-center gap-4 shrink-0 ml-3">
                    <span
                      className={`text-sm font-semibold tabular-nums ${
                        rule.type === 'income' ? 'text-[#1F6E52]' : 'text-[#18181B]'
                      }`}
                    >
                      {rule.type === 'income' ? '+' : '−'}
                      {formatBRL(rule.amount)}
                    </span>
                    <button
                      onClick={() => toggleRecurringRule(rule.id)}
                      className="text-[#63636B] hover:text-[#18181B] cursor-pointer"
                      title={rule.active ? 'Pausar recorrência' : 'Ativar recorrência'}
                    >
                      {rule.active ? (
                        <ToggleRight className="h-5 w-5 text-[#2B5F8A]" />
                      ) : (
                        <ToggleLeft className="h-5 w-5" />
                      )}
                    </button>
                    <button
                      onClick={() => deleteRecurringRule(rule.id)}
                      className="text-[#94949C] hover:text-[#B4433B] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* GOALS TAB */}
      {subTab === 'goals' && (
        <div className="space-y-5">
          <form
            onSubmit={handleAddGoal}
            className="grid grid-cols-1 sm:grid-cols-6 gap-3 p-4 rounded-2xl bg-white border border-[#EAEAE6]"
          >
            <input
              required
              placeholder="Nome da meta (ex: Reserva)"
              value={goalName}
              onChange={(e) => setGoalName(e.target.value)}
              className="sm:col-span-2 px-3 py-2 rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] text-xs text-[#18181B] outline-none"
            />
            <input
              required
              type="number"
              placeholder="Objetivo (R$)"
              value={goalTarget}
              onChange={(e) => setGoalTarget(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] text-xs text-[#18181B] outline-none"
            />
            <input
              type="number"
              placeholder="Acumulado (R$)"
              value={goalCurrent}
              onChange={(e) => setGoalCurrent(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] text-xs text-[#18181B] outline-none"
            />
            <input
              type="number"
              placeholder="Aporte/mês (R$)"
              value={goalMonthly}
              onChange={(e) => setGoalMonthly(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] text-xs text-[#18181B] outline-none"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#1F2937] hover:bg-[#111827] text-white text-xs font-medium cursor-pointer"
            >
              Criar meta
            </button>
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {state.goals.map((goal) => {
              const pct = Math.min(100, (goal.currentAmount / goal.targetAmount) * 100);
              const remaining = Math.max(0, goal.targetAmount - goal.currentAmount);
              const monthsLeft =
                goal.monthlyContribution > 0
                  ? Math.ceil(remaining / goal.monthlyContribution)
                  : null;

              return (
                <div
                  key={goal.id}
                  className="rounded-2xl bg-white border border-[#EAEAE6] p-6 flex flex-col justify-between space-y-5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-[#18181B]">{goal.name}</h3>
                      <p className="text-xs text-[#94949C] mt-0.5">
                        Prazo: {formatDateBR(goal.deadline)}
                      </p>
                    </div>
                    <button
                      onClick={() => deleteGoal(goal.id)}
                      className="text-[#94949C] hover:text-[#B4433B] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div>
                    <div className="flex items-baseline justify-between text-xs mb-2">
                      <span className="text-base font-semibold text-[#18181B] tabular-nums">
                        {formatBRL(goal.currentAmount)}
                      </span>
                      <span className="text-[#94949C] tabular-nums">
                        de {formatBRL(goal.targetAmount)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#EFEFEA] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#2B5F8A] transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#63636B] mt-2">
                      <span>{formatPercent(pct, 1)} concluído</span>
                      <span>
                        {remaining === 0 ? (
                          <span className="text-[#1F6E52] inline-flex items-center gap-1">
                            <CheckCircle2 className="h-3 w-3" /> Concluída
                          </span>
                        ) : monthsLeft ? (
                          `≈ ${monthsLeft} meses (${formatBRL(goal.monthlyContribution)}/mês)`
                        ) : (
                          `Faltam ${formatBRL(remaining)}`
                        )}
                      </span>
                    </div>
                  </div>

                  {editingGoalId === goal.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const num = parseFloat(editingGoalVal.replace(',', '.'));
                        if (!Number.isNaN(num) && num >= 0) {
                          updateGoalProgress(goal.id, num);
                        }
                        setEditingGoalId(null);
                      }}
                      className="flex items-center gap-2"
                    >
                      <div className="relative flex-1">
                        <span className="text-[11px] text-[#94949C] absolute left-2.5 top-1/2 -translate-y-1/2">
                          R$
                        </span>
                        <input
                          autoFocus
                          type="number"
                          step="0.01"
                          min="0"
                          value={editingGoalVal}
                          onChange={(e) => setEditingGoalVal(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') setEditingGoalId(null);
                          }}
                          className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-[#F8F8F6] border border-[#2B5F8A] text-xs text-[#18181B] tabular-nums outline-none"
                        />
                      </div>
                      <button
                        type="submit"
                        className="px-3 py-1.5 rounded-lg bg-[#1F2937] hover:bg-[#111827] text-white text-xs font-medium cursor-pointer"
                      >
                        Salvar
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingGoalId(null)}
                        className="p-1.5 rounded-lg text-[#63636B] hover:bg-[#F2F2EE] cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  ) : (
                    <button
                      onClick={() => {
                        setEditingGoalId(goal.id);
                        setEditingGoalVal(String(goal.currentAmount));
                      }}
                      className="w-full py-2 rounded-lg bg-[#F8F8F6] hover:bg-[#EFEFEA] border border-[#EAEAE6] text-xs font-medium text-[#18181B] transition-colors cursor-pointer"
                    >
                      Atualizar progresso
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
