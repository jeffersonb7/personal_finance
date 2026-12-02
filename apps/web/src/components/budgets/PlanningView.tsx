import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Pencil,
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
import { getRecurringRuleAmountForMonth } from '../../engine/projections';
import {
  CategoryBucket,
  RecurrenceFrequency,
  RecurringRule,
  RecurringRuleAmountChange,
  Transaction,
} from '../../types/finance';
import { InfoTooltip } from '../ui/InfoTooltip';
import { Money } from '../ui/Money';

const SOFT_COLORS = [
  '#475569',
  '#A37B4E',
  '#4E6E8A',
  '#A6544E',
  '#6E6282',
  '#8F6B7A',
  '#9E7458',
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
    updateRecurringRule,
    toggleRecurringRule,
    deleteRecurringRule,
    addRecurringRuleAmountChange,
    updateRecurringRuleAmountChange,
    deleteRecurringRuleAmountChange,
    materializeRecurringRules,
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
  const [recCat, setRecCat] = useState('');
  const [recSource, setRecSource] = useState('');
  const [materializing, setMaterializing] = useState(false);
  const [materializeFeedback, setMaterializeFeedback] = useState<string | null>(null);

  // Edit recurring rule modal state (FV-028)
  const [editingRule, setEditingRule] = useState<RecurringRule | null>(null);
  const [editRecDesc, setEditRecDesc] = useState('');
  const [editRecAmount, setEditRecAmount] = useState('');
  const [editRecType, setEditRecType] = useState<'income' | 'expense'>('expense');
  const [editRecCat, setEditRecCat] = useState('');
  const [editRecDay, setEditRecDay] = useState('10');
  const [editRecSource, setEditRecSource] = useState('');
  const [editRecError, setEditRecError] = useState<string | null>(null);
  const [savingEditRec, setSavingEditRec] = useState(false);

  // Materialize single rule confirmation modal state (FV-028)
  const [materializingRule, setMaterializingRule] = useState<RecurringRule | null>(null);
  const [matDesc, setMatDesc] = useState('');
  const [matAmount, setMatAmount] = useState('');
  const [matDate, setMatDate] = useState('');
  const [matCat, setMatCat] = useState('');
  const [matSource, setMatSource] = useState('');
  const [matBillingMonth, setMatBillingMonth] = useState('');
  const [matStatus, setMatStatus] = useState<Transaction['status']>('cleared');
  const [matError, setMatError] = useState<string | null>(null);

  // Scheduled amount changes (FV-020) inline panel state
  const [expandedRuleId, setExpandedRuleId] = useState<string | null>(null);
  const [newChangeMonth, setNewChangeMonth] = useState<string>(() =>
    addMonthsToKey(getMonthKey(new Date()), 1)
  );
  const [newChangeAmount, setNewChangeAmount] = useState('');
  const [newChangeNote, setNewChangeNote] = useState('');
  const [changeFormError, setChangeFormError] = useState<string | null>(null);
  const [savingChange, setSavingChange] = useState(false);

  const [editingChangeId, setEditingChangeId] = useState<string | null>(null);
  const [editChangeMonth, setEditChangeMonth] = useState('');
  const [editChangeAmount, setEditChangeAmount] = useState('');
  const [editChangeNote, setEditChangeNote] = useState('');
  const [editChangeError, setEditChangeError] = useState<string | null>(null);

  const [goalName, setGoalName] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalCurrent, setGoalCurrent] = useState('');
  const [goalMonthly, setGoalMonthly] = useState('');
  const [goalDeadline, setGoalDeadline] = useState(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    return toISODate(d);
  });

  const recCategories = useMemo(
    () => state.categories.filter((c) => c.type === recType),
    [state.categories, recType]
  );

  useEffect(() => {
    if (!recCategories.some((c) => c.id === recCat)) {
      setRecCat(recCategories[0]?.id || state.categories[0]?.id || '');
    }
  }, [recCategories, recCat, state.categories]);

  useEffect(() => {
    const allSources = [
      ...state.accounts.map((a) => a.id),
      ...(recType === 'expense' ? state.creditCards.map((c) => c.id) : []),
    ];
    if (!allSources.includes(recSource)) {
      setRecSource(state.accounts[0]?.id || '');
    }
  }, [state.accounts, state.creditCards, recType, recSource]);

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
    const hasIncome = monthIncome > 0;
    return {
      essential,
      lifestyle,
      savings: totalSavings,
      essentialPct: hasIncome ? (essential / monthIncome) * 100 : 0,
      lifestylePct: hasIncome ? (lifestyle / monthIncome) * 100 : 0,
      savingsPct: hasIncome ? (totalSavings / monthIncome) * 100 : 0,
    };
  }, [expenseCategories, spentByCategory, monthIncome]);

  const materializedRuleIds = useMemo(() => {
    const set = new Set<string>();
    for (const tx of state.transactions) {
      if (!tx.recurringRuleId) continue;
      const key = tx.creditCardId ? tx.billingMonth || tx.date.slice(0, 7) : tx.date.slice(0, 7);
      if (key === selectedMonth) set.add(tx.recurringRuleId);
    }
    return set;
  }, [state.transactions, selectedMonth]);

  const pendingRecurringCount = useMemo(
    () => state.recurringRules.filter((r) => r.active && !materializedRuleIds.has(r.id)).length,
    [state.recurringRules, materializedRuleIds]
  );

  const handleMaterialize = async (ruleId?: string) => {
    setMaterializing(true);
    setMaterializeFeedback(null);
    const { created, skipped } = await materializeRecurringRules(selectedMonth, ruleId);
    setMaterializing(false);
    if (created > 0) {
      setMaterializeFeedback(
        `${created} ${created === 1 ? 'lançamento gerado' : 'lançamentos gerados'} em ${formatMonthFull(selectedMonth)}${skipped > 0 ? ` (${skipped} já existiam)` : ''}.`
      );
    } else if (skipped > 0) {
      setMaterializeFeedback(`Recorrências de ${formatMonthFull(selectedMonth)} já foram lançadas.`);
    }
    setTimeout(() => setMaterializeFeedback(null), 5000);
  };

  const openEditRuleModal = (rule: RecurringRule) => {
    setEditingRule(rule);
    setEditRecDesc(rule.description);
    setEditRecAmount(String(rule.amount));
    setEditRecType(rule.type);
    setEditRecCat(rule.categoryId);
    setEditRecDay(String(rule.dayOfMonth));
    setEditRecSource(rule.creditCardId || rule.accountId || state.accounts[0]?.id || '');
    setEditRecError(null);
  };

  const handleSaveEditRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRule) return;
    setEditRecError(null);

    const val = parseFloat(editRecAmount.replace(',', '.'));
    const dayNum = parseInt(editRecDay, 10);
    if (!editRecDesc.trim()) {
      setEditRecError('Informe uma descrição.');
      return;
    }
    if (Number.isNaN(val) || val <= 0) {
      setEditRecError('Informe um valor maior que zero.');
      return;
    }
    if (Number.isNaN(dayNum) || dayNum < 1 || dayNum > 31) {
      setEditRecError('Informe um dia do mês entre 1 e 31.');
      return;
    }
    if (!editRecCat) {
      setEditRecError('Selecione uma categoria.');
      return;
    }

    const isCard =
      editRecType === 'expense' && state.creditCards.some((c) => c.id === editRecSource);

    setSavingEditRec(true);
    try {
      await updateRecurringRule(editingRule.id, {
        description: editRecDesc.trim(),
        amount: val,
        type: editRecType,
        categoryId: editRecCat,
        dayOfMonth: dayNum,
        accountId: isCard ? null : editRecSource || null,
        creditCardId: isCard ? editRecSource : null,
      });
      setEditingRule(null);
    } catch (err) {
      setEditRecError(err instanceof Error ? err.message : 'Erro ao atualizar recorrência.');
    } finally {
      setSavingEditRec(false);
    }
  };

  const openMaterializeModal = (rule: RecurringRule) => {
    const [yStr, mStr] = selectedMonth.split('-');
    const daysInMonth = new Date(parseInt(yStr, 10), parseInt(mStr, 10), 0).getDate();
    const day = String(Math.min(rule.dayOfMonth, daysInMonth)).padStart(2, '0');
    const effectiveAmount = getRecurringRuleAmountForMonth(rule, selectedMonth);

    setMaterializingRule(rule);
    setMatDesc(rule.description);
    setMatAmount(effectiveAmount.toFixed(2));
    setMatDate(`${selectedMonth}-${day}`);
    setMatCat(rule.categoryId);
    setMatSource(rule.creditCardId || rule.accountId || state.accounts[0]?.id || '');
    setMatBillingMonth(selectedMonth);
    setMatStatus('cleared');
    setMatError(null);
  };

  const handleConfirmMaterialize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!materializingRule) return;
    setMatError(null);

    const val = parseFloat(matAmount.replace(',', '.'));
    if (!matDesc.trim()) {
      setMatError('Informe uma descrição para o lançamento.');
      return;
    }
    if (Number.isNaN(val) || val <= 0) {
      setMatError('Informe um valor maior que zero.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(matDate)) {
      setMatError('Informe uma data válida.');
      return;
    }
    if (!matCat) {
      setMatError('Selecione uma categoria.');
      return;
    }
    if (!matSource) {
      setMatError('Selecione uma conta bancária ou cartão de crédito.');
      return;
    }

    const isCard =
      materializingRule.type === 'expense' &&
      state.creditCards.some((c) => c.id === matSource);

    if (isCard && !/^\d{4}-\d{2}$/.test(matBillingMonth)) {
      setMatError('Informe um mês de fatura válido.');
      return;
    }

    setMaterializing(true);
    setMaterializeFeedback(null);
    try {
      const { created, skipped } = await materializeRecurringRules(
        selectedMonth,
        materializingRule.id,
        {
          description: matDesc.trim(),
          amount: val,
          occurredOn: matDate,
          categoryId: matCat,
          accountId: isCard ? null : matSource,
          creditCardId: isCard ? matSource : null,
          billingMonth: isCard ? matBillingMonth : null,
          status: matStatus,
        }
      );
      setMaterializingRule(null);
      if (created > 0) {
        setMaterializeFeedback(
          `Lançamento "${matDesc.trim()}" enviado ao extrato (${formatMonthFull(selectedMonth)}).`
        );
      } else if (skipped > 0) {
        setMaterializeFeedback(
          `Esta recorrência já foi lançada em ${formatMonthFull(selectedMonth)}.`
        );
      }
      setTimeout(() => setMaterializeFeedback(null), 5000);
    } catch (err) {
      setMatError(err instanceof Error ? err.message : 'Erro ao lançar no extrato.');
    } finally {
      setMaterializing(false);
    }
  };

  const resolveEffectiveDateFromMonth = (monthVal: string, ruleStartDate: string): string => {
    const startMonth = ruleStartDate.slice(0, 7);
    if (monthVal === startMonth) return ruleStartDate;
    return `${monthVal}-01`;
  };

  const handleToggleChangesPanel = (ruleId: string) => {
    if (expandedRuleId === ruleId) {
      setExpandedRuleId(null);
      setEditingChangeId(null);
      setChangeFormError(null);
      setEditChangeError(null);
      return;
    }
    setExpandedRuleId(ruleId);
    setEditingChangeId(null);
    setNewChangeMonth(addMonthsToKey(selectedMonth, 1));
    setNewChangeAmount('');
    setNewChangeNote('');
    setChangeFormError(null);
    setEditChangeError(null);
  };

  const handleAddAmountChange = async (e: React.FormEvent, ruleId: string, ruleStartDate: string) => {
    e.preventDefault();
    setChangeFormError(null);
    const val = parseFloat(newChangeAmount.replace(',', '.'));
    if (Number.isNaN(val) || val <= 0) {
      setChangeFormError('Informe um valor maior que zero.');
      return;
    }
    if (!/^\d{4}-\d{2}$/.test(newChangeMonth)) {
      setChangeFormError('Informe um mês de vigência válido.');
      return;
    }

    const effectiveFrom = resolveEffectiveDateFromMonth(newChangeMonth, ruleStartDate);
    setSavingChange(true);
    try {
      await addRecurringRuleAmountChange(ruleId, {
        amount: val,
        effectiveFrom,
        note: newChangeNote.trim() || undefined,
      });
      setNewChangeAmount('');
      setNewChangeNote('');
      setNewChangeMonth(addMonthsToKey(newChangeMonth, 1));
    } catch (err) {
      setChangeFormError(err instanceof Error ? err.message : 'Erro ao programar alteração.');
    } finally {
      setSavingChange(false);
    }
  };

  const handleStartEditChange = (change: RecurringRuleAmountChange) => {
    setEditingChangeId(change.id);
    setEditChangeMonth(change.effectiveFrom.slice(0, 7));
    setEditChangeAmount(String(change.amount));
    setEditChangeNote(change.note || '');
    setEditChangeError(null);
  };

  const handleSaveEditChange = async (
    e: React.FormEvent,
    ruleId: string,
    changeId: string,
    ruleStartDate: string
  ) => {
    e.preventDefault();
    setEditChangeError(null);
    const val = parseFloat(editChangeAmount.replace(',', '.'));
    if (Number.isNaN(val) || val <= 0) {
      setEditChangeError('Informe um valor maior que zero.');
      return;
    }
    if (!/^\d{4}-\d{2}$/.test(editChangeMonth)) {
      setEditChangeError('Informe um mês de vigência válido.');
      return;
    }

    const effectiveFrom = resolveEffectiveDateFromMonth(editChangeMonth, ruleStartDate);
    setSavingChange(true);
    try {
      await updateRecurringRuleAmountChange(ruleId, changeId, {
        amount: val,
        effectiveFrom,
        note: editChangeNote.trim(),
      });
      setEditingChangeId(null);
    } catch (err) {
      setEditChangeError(err instanceof Error ? err.message : 'Erro ao atualizar alteração.');
    } finally {
      setSavingChange(false);
    }
  };

  const handleDeleteAmountChange = async (ruleId: string, changeId: string) => {
    setChangeFormError(null);
    try {
      await deleteRecurringRuleAmountChange(ruleId, changeId);
      if (editingChangeId === changeId) setEditingChangeId(null);
    } catch (err) {
      setChangeFormError(err instanceof Error ? err.message : 'Erro ao remover alteração.');
    }
  };

  const handleAddRecurring = (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseFloat(recAmount.replace(',', '.'));
    const categoryId = recCat || recCategories[0]?.id || state.categories[0]?.id;
    if (!recDesc.trim() || Number.isNaN(val) || val <= 0 || !categoryId) return;
    const isCard = state.creditCards.some((c) => c.id === recSource);
    addRecurringRule({
      description: recDesc.trim(),
      amount: val,
      type: recType,
      categoryId,
      accountId: isCard ? undefined : recSource || state.accounts[0]?.id,
      creditCardId: isCard && recType === 'expense' ? recSource : undefined,
      frequency: recFreq,
      dayOfMonth: Math.min(31, Math.max(1, parseInt(recDay, 10) || 10)),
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
    <div className="space-y-7">
      {/* Header + Segmented Switch */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink-primary">Planejamento</h1>
          <p className="text-xs text-ink-secondary mt-1">
            Orçamentos mensais, contas recorrentes que alimentam projeções e metas financeiras
          </p>
        </div>

        <div className="inline-flex rounded-lg bg-surface-subtle p-1 self-start">
          {[
            { id: 'budgets', label: 'Orçamentos' },
            { id: 'recurring', label: `Recorrências (${state.recurringRules.length})` },
            { id: 'goals', label: `Metas (${state.goals.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSubTab(tab.id as typeof subTab)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                subTab === tab.id
                  ? 'bg-surface text-ink-primary shadow-xs'
                  : 'text-ink-secondary hover:text-ink-primary'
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
              <div className="inline-flex items-center rounded-lg bg-surface border border-hairline p-0.5">
                <button
                  type="button"
                  onClick={() => setSelectedMonth((m) => addMonthsToKey(m, -1))}
                  className="p-1.5 rounded-md text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer"
                  title="Mês anterior"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="px-3 text-xs font-semibold text-ink-primary min-w-32 text-center">
                  {formatMonthFull(selectedMonth)}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedMonth((m) => addMonthsToKey(m, 1))}
                  className="p-1.5 rounded-md text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer"
                  title="Próximo mês"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                Orçamento mensal · renova todo mês
                <InfoTooltip metricKey="budgetEnvelope" />
              </span>
            </div>

            <button
              type="button"
              onClick={() => setShowNewCatForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-surface border border-hairline hover:bg-surface-subtle text-xs font-medium text-ink-primary transition-colors cursor-pointer self-start sm:self-auto"
            >
              <Plus className="h-3.5 w-3.5" />
              Nova categoria
            </button>
          </div>

          {showNewCatForm && (
            <form
              onSubmit={handleAddCategory}
              className="rounded-2xl bg-surface border border-hairline p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-ink-primary">
                  Criar categoria de orçamento mensal
                </h3>
                <button
                  type="button"
                  onClick={() => setShowNewCatForm(false)}
                  className="p-1 rounded-md text-ink-muted hover:text-ink-primary transition-colors cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label htmlFor="cat-name" className="block text-[11px] font-medium text-ink-secondary mb-1">
                    Nome da categoria
                  </label>
                  <input
                    id="cat-name"
                    autoFocus
                    required
                    placeholder="Ex: Pets, Viagens, Cursos"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary placeholder-ink-muted outline-none transition-colors"
                  />
                </div>
                <div>
                  <label htmlFor="cat-bucket" className="block text-[11px] font-medium text-ink-secondary mb-1">
                    Grupo (50/30/20)
                  </label>
                  <select
                    id="cat-bucket"
                    value={newCatBucket}
                    onChange={(e) =>
                      setNewCatBucket(e.target.value as Exclude<CategoryBucket, 'income'>)
                    }
                    className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary outline-none transition-colors"
                  >
                    <option value="essential">Essenciais (50%)</option>
                    <option value="lifestyle">Estilo de vida (30%)</option>
                    <option value="savings">Poupança & Metas (20%)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="cat-budget" className="block text-[11px] font-medium text-ink-secondary mb-1">
                    Teto mensal (R$)
                  </label>
                  <input
                    id="cat-budget"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0,00"
                    value={newCatBudget}
                    onChange={(e) => setNewCatBudget(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary placeholder-ink-muted tabular-nums outline-none transition-colors"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-ink-secondary">Cor:</span>
                  {SOFT_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setNewCatColor(color)}
                      className={`h-5 w-5 rounded-full cursor-pointer transition-transform ${
                        newCatColor === color ? 'ring-2 ring-offset-2 ring-action-primary scale-110' : ''
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-action-primary hover:bg-action-primary-hover text-white text-xs font-medium transition-colors cursor-pointer"
                >
                  Criar categoria
                </button>
              </div>
            </form>
          )}

          {/* 50/30/20 Overview */}
          <section className="rounded-2xl bg-surface border border-hairline p-6">
            <div className="flex items-center justify-between mb-5">
              <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-primary">
                Equilíbrio da renda · Regra 50 / 30 / 20
                <InfoTooltip metricKey="rule503020" />
              </h2>
              <span className="text-xs text-ink-secondary tabular-nums">
                Receita do mês: <strong className="text-ink-primary">{formatBRL(monthIncome)}</strong>
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:divide-x md:divide-hairline">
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
                    <span className="text-ink-secondary">{b.title}</span>
                    <span
                      className={`font-semibold tabular-nums ${
                        b.ok ? 'text-positive' : 'text-warning'
                      }`}
                    >
                      {formatPercent(b.pct, 1)}
                    </span>
                  </div>
                  <div className="mt-1">
                    <Money value={b.value} size="lg" className="text-ink-primary" />
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-surface-subtle mt-2.5 overflow-hidden">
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
                  className="group rounded-2xl bg-surface border border-hairline p-5 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full opacity-85"
                        style={{ backgroundColor: cat.color }}
                      />
                      <span className="text-sm font-medium text-ink-primary">{cat.name}</span>
                      {over && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-negative-bg text-negative font-medium">
                          Acima do teto
                        </span>
                      )}
                      {warn && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-warning-bg text-warning font-medium">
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
                          <span className="text-[11px] text-ink-muted absolute left-2 top-1/2 -translate-y-1/2">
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
                            className="w-28 pl-7 pr-2 py-1 rounded-lg bg-canvas border border-projection focus:bg-surface text-xs text-ink-primary tabular-nums outline-none transition-colors"
                          />
                        </div>
                        <button
                          type="submit"
                          title="Salvar teto"
                          className="p-1.5 rounded-lg bg-action-primary hover:bg-action-primary-hover text-white transition-colors cursor-pointer"
                        >
                          <Check className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingBudgetId(null)}
                          title="Cancelar"
                          className="p-1.5 rounded-lg text-ink-secondary hover:bg-surface-subtle transition-colors cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => {
                            setEditingBudgetId(cat.id);
                            setEditingBudgetVal(String(budget));
                          }}
                          className="text-xs px-2 py-1 rounded-md text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer"
                        >
                          Editar teto
                        </button>
                        <button
                          onClick={() => deleteCategory(cat.id)}
                          title="Excluir categoria"
                          className="p-1.5 rounded-lg text-ink-muted opacity-40 group-hover:opacity-100 hover:text-negative hover:bg-negative-bg transition-all cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex items-baseline justify-between text-xs tabular-nums">
                    <Money value={spent} size="md" className="text-ink-primary" />
                    <span className="text-ink-muted">
                      de {formatBRL(budget)} ({formatPercent(pct, 0)})
                    </span>
                  </div>

                  <div className="h-1.5 w-full rounded-full bg-surface-subtle overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        over ? 'bg-negative' : warn ? 'bg-warning' : 'bg-projection'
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
          {/* Month Switcher + Materialize All */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2">
              <div className="inline-flex items-center rounded-lg bg-surface border border-hairline p-0.5">
                <button
                  type="button"
                  onClick={() => setSelectedMonth((m) => addMonthsToKey(m, -1))}
                  className="p-1.5 rounded-md text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer"
                  title="Mês anterior"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="px-3 text-xs font-semibold text-ink-primary min-w-32 text-center">
                  {formatMonthFull(selectedMonth)}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedMonth((m) => addMonthsToKey(m, 1))}
                  className="p-1.5 rounded-md text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer"
                  title="Próximo mês"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                {pendingRecurringCount > 0
                  ? `${pendingRecurringCount} ${pendingRecurringCount === 1 ? 'pendente' : 'pendentes'} no mês`
                  : 'Tudo lançado no mês'}
                <InfoTooltip metricKey="recurringRulesImpact" />
              </span>
            </div>

            <button
              type="button"
              disabled={materializing || pendingRecurringCount === 0}
              onClick={() => void handleMaterialize()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-action-primary hover:bg-action-primary-hover disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-medium transition-colors cursor-pointer self-start sm:self-auto"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {materializing
                ? 'Lançando...'
                : `Lançar todas do mês${pendingRecurringCount > 0 ? ` (${pendingRecurringCount})` : ''}`}
            </button>
          </div>

          {materializeFeedback && (
            <div className="px-4 py-2.5 rounded-xl bg-positive-bg border border-positive-border text-xs text-positive">
              {materializeFeedback}
            </div>
          )}

          <form
            onSubmit={handleAddRecurring}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-8 gap-3 items-end p-4 rounded-2xl bg-surface border border-hairline"
          >
            <div className="sm:col-span-2">
              <label htmlFor="rec-desc" className="block text-[11px] font-medium text-ink-secondary mb-1">
                Descrição
              </label>
              <input
                id="rec-desc"
                required
                placeholder="Ex: Salário, Aluguel"
                value={recDesc}
                onChange={(e) => setRecDesc(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary placeholder-ink-muted outline-none transition-colors"
              />
            </div>
            <div>
              <label htmlFor="rec-amount" className="block text-[11px] font-medium text-ink-secondary mb-1">
                Valor (R$)
              </label>
              <input
                id="rec-amount"
                required
                type="number"
                step="0.01"
                min="0.01"
                placeholder="0,00"
                value={recAmount}
                onChange={(e) => setRecAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary placeholder-ink-muted tabular-nums outline-none transition-colors"
              />
            </div>
            <div>
              <label htmlFor="rec-type" className="block text-[11px] font-medium text-ink-secondary mb-1">
                Tipo
              </label>
              <select
                id="rec-type"
                value={recType}
                onChange={(e) => setRecType(e.target.value as 'income' | 'expense')}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary outline-none transition-colors"
              >
                <option value="expense">Despesa fixa</option>
                <option value="income">Receita recorrente</option>
              </select>
            </div>
            <div>
              <label htmlFor="rec-cat" className="block text-[11px] font-medium text-ink-secondary mb-1">
                Categoria
              </label>
              <select
                id="rec-cat"
                value={recCat}
                onChange={(e) => setRecCat(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary outline-none transition-colors"
              >
                {recCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="rec-source" className="block text-[11px] font-medium text-ink-secondary mb-1">
                Conta / Cartão
              </label>
              <select
                id="rec-source"
                value={recSource}
                onChange={(e) => setRecSource(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary outline-none transition-colors"
              >
                {state.accounts.length > 0 && (
                  <optgroup label="Contas bancárias">
                    {state.accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {recType === 'expense' && state.creditCards.length > 0 && (
                  <optgroup label="Cartões de crédito">
                    {state.creditCards.map((card) => (
                      <option key={card.id} value={card.id}>
                        {card.name} (Cartão)
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
            <div>
              <label htmlFor="rec-day" className="block text-[11px] font-medium text-ink-secondary mb-1">
                Dia do mês
              </label>
              <input
                id="rec-day"
                type="number"
                min="1"
                max="31"
                placeholder="1 a 31"
                value={recDay}
                onChange={(e) => setRecDay(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary placeholder-ink-muted tabular-nums outline-none transition-colors"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-action-primary hover:bg-action-primary-hover text-white text-xs font-medium transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Adicionar
            </button>
          </form>

          <div className="rounded-2xl bg-surface border border-hairline divide-y divide-hairline">
            {state.recurringRules.map((rule) => {
              const cat = state.categories.find((c) => c.id === rule.categoryId);
              const alreadyMaterialized = materializedRuleIds.has(rule.id);
              const effectiveAmount = getRecurringRuleAmountForMonth(rule, selectedMonth);
              const amountChanges = rule.amountChanges || [];
              const hasAdjustedInMonth = Math.abs(effectiveAmount - rule.amount) > 0.001;
              const isExpanded = expandedRuleId === rule.id;

              return (
                <div
                  key={rule.id}
                  className={`transition-colors ${rule.active ? '' : 'opacity-50'}`}
                >
                  <div className="group flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-6 py-4 hover:bg-surface-hover transition-colors">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium text-ink-primary truncate">
                          {rule.description}
                        </p>
                        {alreadyMaterialized && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-positive-bg text-positive shrink-0">
                            <Check className="h-2.5 w-2.5" />
                            Lançado
                          </span>
                        )}
                        {hasAdjustedInMonth && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-projection-bg text-projection shrink-0">
                            Valor reajustado
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-ink-muted mt-0.5">
                        Todo dia {rule.dayOfMonth} · {cat?.name || 'Geral'} ·{' '}
                        {rule.creditCardId
                          ? `${state.creditCards.find((c) => c.id === rule.creditCardId)?.name || 'Cartão de crédito'} (Cartão)`
                          : state.accounts.find((a) => a.id === rule.accountId)?.name || 'Conta bancária'}
                        {hasAdjustedInMonth && (
                          <> · Valor inicial {formatBRL(rule.amount)}</>
                        )}
                      </p>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <Money
                        value={rule.type === 'income' ? effectiveAmount : -effectiveAmount}
                        showSign={rule.type === 'income'}
                        size="md"
                        className={rule.type === 'income' ? 'text-positive' : 'text-ink-primary'}
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditRuleModal(rule)}
                          className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-md bg-surface border border-hairline hover:bg-surface-subtle text-ink-secondary hover:text-ink-primary transition-colors cursor-pointer"
                          title="Editar dados da recorrência"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>Editar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleChangesPanel(rule.id)}
                          className={`inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-md border transition-colors cursor-pointer ${
                            isExpanded || amountChanges.length > 0
                              ? 'bg-projection-bg border-projection/30 text-projection font-medium'
                              : 'bg-surface border-hairline hover:bg-surface-subtle text-ink-secondary hover:text-ink-primary'
                          }`}
                          title="Programar alteração de valor a partir de um mês"
                        >
                          <CalendarClock className="h-3.5 w-3.5" />
                          <span>
                            Reajustes{amountChanges.length > 0 ? ` (${amountChanges.length})` : ''}
                          </span>
                        </button>
                        {rule.active && !alreadyMaterialized && (
                          <button
                            type="button"
                            disabled={materializing}
                            onClick={() => openMaterializeModal(rule)}
                            className="text-xs px-2.5 py-1 rounded-md bg-surface border border-hairline hover:bg-surface-subtle text-ink-primary font-medium transition-colors cursor-pointer disabled:opacity-40"
                            title={`Revisar dados e lançar em ${formatMonthFull(selectedMonth)}`}
                          >
                            Lançar no mês
                          </button>
                        )}
                        <button
                          onClick={() => toggleRecurringRule(rule.id)}
                          className="text-ink-secondary hover:text-ink-primary transition-colors cursor-pointer"
                          title={rule.active ? 'Pausar recorrência' : 'Ativar recorrência'}
                        >
                          {rule.active ? (
                            <ToggleRight className="h-5 w-5 text-projection" />
                          ) : (
                            <ToggleLeft className="h-5 w-5" />
                          )}
                        </button>
                        <button
                          onClick={() => deleteRecurringRule(rule.id)}
                          title="Excluir recorrência"
                          className="p-1.5 rounded-lg text-ink-muted opacity-40 group-hover:opacity-100 hover:text-negative hover:bg-negative-bg transition-all cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="px-6 py-4 bg-canvas/70 border-t border-hairline space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <h4 className="text-xs font-semibold text-ink-primary">
                            Alterações programadas de valor
                          </h4>
                          <p className="text-[11px] text-ink-secondary">
                            Valor inicial: <strong className="text-ink-primary tabular-nums">{formatBRL(rule.amount)}</strong> (desde {formatDateBR(rule.startDate)}). Meses anteriores preservam o valor vigente na época.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleToggleChangesPanel(rule.id)}
                          className="p-1 rounded-md text-ink-muted hover:text-ink-primary self-end sm:self-auto cursor-pointer"
                          title="Fechar painel"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      {amountChanges.length > 0 && (
                        <div className="rounded-xl bg-surface border border-hairline divide-y divide-hairline">
                          {amountChanges.map((ch) =>
                            editingChangeId === ch.id ? (
                              <form
                                key={ch.id}
                                onSubmit={(e) =>
                                  void handleSaveEditChange(e, rule.id, ch.id, rule.startDate)
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape') {
                                    setEditingChangeId(null);
                                    setEditChangeError(null);
                                  }
                                }}
                                className="p-3 space-y-2"
                              >
                                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                                  <div>
                                    <label className="block text-[10px] font-medium text-ink-secondary mb-1">
                                      A partir do mês
                                    </label>
                                    <input
                                      type="month"
                                      required
                                      value={editChangeMonth}
                                      onChange={(e) => {
                                        setEditChangeMonth(e.target.value);
                                        setEditChangeError(null);
                                      }}
                                      className="w-full px-2.5 py-1.5 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary outline-none"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-medium text-ink-secondary mb-1">
                                      Novo valor (R$)
                                    </label>
                                    <input
                                      autoFocus
                                      type="number"
                                      step="0.01"
                                      min="0.01"
                                      required
                                      value={editChangeAmount}
                                      onChange={(e) => {
                                        setEditChangeAmount(e.target.value);
                                        setEditChangeError(null);
                                      }}
                                      className="w-full px-2.5 py-1.5 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary tabular-nums outline-none"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-medium text-ink-secondary mb-1">
                                      Observação (opcional)
                                    </label>
                                    <input
                                      type="text"
                                      maxLength={255}
                                      placeholder="Ex: Reajuste anual"
                                      value={editChangeNote}
                                      onChange={(e) => setEditChangeNote(e.target.value)}
                                      className="w-full px-2.5 py-1.5 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary placeholder-ink-muted outline-none"
                                    />
                                  </div>
                                  <div className="flex items-center gap-1.5 justify-end">
                                    <button
                                      type="submit"
                                      disabled={savingChange}
                                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-action-primary hover:bg-action-primary-hover text-white text-xs font-medium cursor-pointer disabled:opacity-40"
                                    >
                                      <Check className="h-3 w-3" /> Salvar
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingChangeId(null);
                                        setEditChangeError(null);
                                      }}
                                      className="p-1.5 rounded-lg text-ink-secondary hover:bg-surface-subtle cursor-pointer"
                                      title="Cancelar"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                                {editChangeError && (
                                  <p className="text-[11px] text-negative">{editChangeError}</p>
                                )}
                              </form>
                            ) : (
                              <div
                                key={ch.id}
                                className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                              >
                                <div className="min-w-0">
                                  <span className="font-medium text-ink-primary">
                                    A partir de {formatMonthFull(ch.effectiveFrom.slice(0, 7))}
                                  </span>
                                  <span className="text-ink-muted ml-2">
                                    ({formatDateBR(ch.effectiveFrom)})
                                  </span>
                                  {ch.note && (
                                    <span className="text-ink-secondary ml-2">· {ch.note}</span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <Money
                                    value={rule.type === 'income' ? ch.amount : -ch.amount}
                                    showSign={rule.type === 'income'}
                                    size="sm"
                                    className={
                                      rule.type === 'income' ? 'text-positive' : 'text-ink-primary'
                                    }
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditChange(ch)}
                                    title="Editar alteração"
                                    className="p-1 rounded-md text-ink-muted hover:text-ink-primary hover:bg-surface-subtle cursor-pointer"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteAmountChange(rule.id, ch.id)}
                                    title="Remover alteração"
                                    className="p-1 rounded-md text-ink-muted hover:text-negative hover:bg-negative-bg cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            )
                          )}
                        </div>
                      )}

                      <form
                        onSubmit={(e) => void handleAddAmountChange(e, rule.id, rule.startDate)}
                        className="space-y-2"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
                          <div>
                            <label
                              htmlFor={`change-month-${rule.id}`}
                              className="block text-[11px] font-medium text-ink-secondary mb-1"
                            >
                              Vigente a partir do mês
                            </label>
                            <input
                              id={`change-month-${rule.id}`}
                              type="month"
                              required
                              value={newChangeMonth}
                              onChange={(e) => {
                                setNewChangeMonth(e.target.value);
                                setChangeFormError(null);
                              }}
                              className={`w-full px-3 py-1.5 rounded-lg bg-surface border text-xs text-ink-primary outline-none transition-colors ${
                                changeFormError
                                  ? 'border-negative'
                                  : 'border-hairline focus:border-projection'
                              }`}
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`change-amount-${rule.id}`}
                              className="block text-[11px] font-medium text-ink-secondary mb-1"
                            >
                              Novo valor (R$)
                            </label>
                            <input
                              id={`change-amount-${rule.id}`}
                              type="number"
                              step="0.01"
                              min="0.01"
                              required
                              placeholder="0,00"
                              value={newChangeAmount}
                              onChange={(e) => {
                                setNewChangeAmount(e.target.value);
                                setChangeFormError(null);
                              }}
                              className={`w-full px-3 py-1.5 rounded-lg bg-surface border text-xs text-ink-primary placeholder-ink-muted tabular-nums outline-none transition-colors ${
                                changeFormError
                                  ? 'border-negative'
                                  : 'border-hairline focus:border-projection'
                              }`}
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`change-note-${rule.id}`}
                              className="block text-[11px] font-medium text-ink-secondary mb-1"
                            >
                              Motivo (opcional)
                            </label>
                            <input
                              id={`change-note-${rule.id}`}
                              type="text"
                              maxLength={255}
                              placeholder="Ex: Reajuste IGPM, mudança de plano"
                              value={newChangeNote}
                              onChange={(e) => setNewChangeNote(e.target.value)}
                              className="w-full px-3 py-1.5 rounded-lg bg-surface border border-hairline focus:border-projection text-xs text-ink-primary placeholder-ink-muted outline-none transition-colors"
                            />
                          </div>
                          <button
                            type="submit"
                            disabled={savingChange}
                            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-action-primary hover:bg-action-primary-hover text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-40"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            {savingChange ? 'Salvando...' : 'Programar valor'}
                          </button>
                        </div>
                        {changeFormError && (
                          <p className="text-[11px] text-negative">{changeFormError}</p>
                        )}
                      </form>
                    </div>
                  )}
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
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 items-end p-4 rounded-2xl bg-surface border border-hairline"
          >
            <div className="sm:col-span-2">
              <label htmlFor="goal-name" className="block text-[11px] font-medium text-ink-secondary mb-1">
                Nome da meta
              </label>
              <input
                id="goal-name"
                required
                placeholder="Ex: Reserva de emergência"
                value={goalName}
                onChange={(e) => setGoalName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary placeholder-ink-muted outline-none transition-colors"
              />
            </div>
            <div>
              <label htmlFor="goal-target" className="block text-[11px] font-medium text-ink-secondary mb-1">
                Objetivo (R$)
              </label>
              <input
                id="goal-target"
                required
                type="number"
                min="0.01"
                step="0.01"
                placeholder="0,00"
                value={goalTarget}
                onChange={(e) => setGoalTarget(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary placeholder-ink-muted tabular-nums outline-none transition-colors"
              />
            </div>
            <div>
              <label htmlFor="goal-current" className="block text-[11px] font-medium text-ink-secondary mb-1">
                Acumulado (R$)
              </label>
              <input
                id="goal-current"
                type="number"
                min="0"
                step="0.01"
                placeholder="0,00"
                value={goalCurrent}
                onChange={(e) => setGoalCurrent(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary placeholder-ink-muted tabular-nums outline-none transition-colors"
              />
            </div>
            <div>
              <label htmlFor="goal-monthly" className="block text-[11px] font-medium text-ink-secondary mb-1">
                Aporte mensal (R$)
              </label>
              <input
                id="goal-monthly"
                type="number"
                min="0"
                step="0.01"
                placeholder="0,00"
                value={goalMonthly}
                onChange={(e) => setGoalMonthly(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary placeholder-ink-muted tabular-nums outline-none transition-colors"
              />
            </div>
            <div>
              <label htmlFor="goal-deadline" className="block text-[11px] font-medium text-ink-secondary mb-1">
                Prazo
              </label>
              <input
                id="goal-deadline"
                required
                type="date"
                value={goalDeadline}
                onChange={(e) => setGoalDeadline(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary outline-none transition-colors"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-action-primary hover:bg-action-primary-hover text-white text-xs font-medium transition-colors cursor-pointer"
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
                  className="group rounded-2xl bg-surface border border-hairline p-6 flex flex-col justify-between space-y-5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-ink-primary">{goal.name}</h3>
                      <p className="text-xs text-ink-muted mt-0.5">
                        Prazo: {formatDateBR(goal.deadline)}
                      </p>
                    </div>
                    <button
                      onClick={() => deleteGoal(goal.id)}
                      title="Excluir meta"
                      className="p-1.5 rounded-lg text-ink-muted opacity-40 group-hover:opacity-100 hover:text-negative hover:bg-negative-bg transition-all cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div>
                    <div className="flex items-baseline justify-between text-xs mb-2">
                      <Money value={goal.currentAmount} size="lg" className="text-ink-primary" />
                      <span className="text-ink-muted tabular-nums">
                        de {formatBRL(goal.targetAmount)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-surface-subtle overflow-hidden">
                      <div
                        className="h-full rounded-full bg-projection transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-ink-secondary mt-2">
                      <span className="inline-flex items-center gap-1">
                        {formatPercent(pct, 1)} concluído
                        <InfoTooltip metricKey="goalProgress" />
                      </span>
                      <span>
                        {remaining === 0 ? (
                          <span className="text-positive inline-flex items-center gap-1">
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
                        <span className="text-[11px] text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2">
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
                          className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-canvas border border-projection focus:bg-surface text-xs text-ink-primary tabular-nums outline-none transition-colors"
                        />
                      </div>
                      <button
                        type="submit"
                        className="px-3 py-1.5 rounded-lg bg-action-primary hover:bg-action-primary-hover text-white text-xs font-medium transition-colors cursor-pointer"
                      >
                        Salvar
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingGoalId(null)}
                        className="p-1.5 rounded-lg text-ink-secondary hover:bg-surface-subtle transition-colors cursor-pointer"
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
                      className="w-full py-2 rounded-lg bg-surface hover:bg-surface-subtle border border-hairline text-xs font-medium text-ink-primary transition-colors cursor-pointer"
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

      {/* EDIT RECURRING RULE MODAL (FV-028) */}
      {editingRule && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-recurring-modal-title"
          onClick={() => !savingEditRec && setEditingRule(null)}
        >
          <form
            onSubmit={handleSaveEditRule}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-surface border border-hairline p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="edit-recurring-modal-title"
                  className="text-sm font-semibold text-ink-primary"
                >
                  Editar recorrência
                </h3>
                <p className="text-[11px] text-ink-secondary mt-0.5">
                  Alterações atualizam a regra para próximos lançamentos sem modificar o histórico já lançado.
                </p>
              </div>
              <button
                type="button"
                disabled={savingEditRec}
                onClick={() => setEditingRule(null)}
                className="p-1 rounded-md text-ink-muted hover:text-ink-primary hover:bg-surface-subtle cursor-pointer"
                title="Fechar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="edit-rec-desc"
                  className="block text-[11px] font-medium text-ink-secondary mb-1"
                >
                  Descrição
                </label>
                <input
                  id="edit-rec-desc"
                  autoFocus
                  required
                  value={editRecDesc}
                  onChange={(e) => setEditRecDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary outline-none transition-colors"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-rec-amount"
                  className="block text-[11px] font-medium text-ink-secondary mb-1"
                >
                  Valor base (R$)
                </label>
                <input
                  id="edit-rec-amount"
                  required
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={editRecAmount}
                  onChange={(e) => setEditRecAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary tabular-nums outline-none transition-colors"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-rec-day"
                  className="block text-[11px] font-medium text-ink-secondary mb-1"
                >
                  Dia do mês
                </label>
                <input
                  id="edit-rec-day"
                  required
                  type="number"
                  min="1"
                  max="31"
                  value={editRecDay}
                  onChange={(e) => setEditRecDay(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary tabular-nums outline-none transition-colors"
                />
              </div>

              <div>
                <label
                  htmlFor="edit-rec-type"
                  className="block text-[11px] font-medium text-ink-secondary mb-1"
                >
                  Tipo
                </label>
                <select
                  id="edit-rec-type"
                  value={editRecType}
                  onChange={(e) => {
                    const nextType = e.target.value as 'income' | 'expense';
                    setEditRecType(nextType);
                    const matchingCats = state.categories.filter((c) => c.type === nextType);
                    if (!matchingCats.some((c) => c.id === editRecCat)) {
                      setEditRecCat(matchingCats[0]?.id || '');
                    }
                    if (
                      nextType === 'income' &&
                      state.creditCards.some((c) => c.id === editRecSource)
                    ) {
                      setEditRecSource(state.accounts[0]?.id || '');
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary outline-none transition-colors"
                >
                  <option value="expense">Despesa fixa</option>
                  <option value="income">Receita recorrente</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="edit-rec-cat"
                  className="block text-[11px] font-medium text-ink-secondary mb-1"
                >
                  Categoria
                </label>
                <select
                  id="edit-rec-cat"
                  value={editRecCat}
                  onChange={(e) => setEditRecCat(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary outline-none transition-colors"
                >
                  {state.categories
                    .filter((c) => c.type === editRecType)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="edit-rec-source"
                  className="block text-[11px] font-medium text-ink-secondary mb-1"
                >
                  Conta bancária ou cartão de crédito
                </label>
                <select
                  id="edit-rec-source"
                  value={editRecSource}
                  onChange={(e) => setEditRecSource(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary outline-none transition-colors"
                >
                  {state.accounts.length > 0 && (
                    <optgroup label="Contas bancárias">
                      {state.accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {editRecType === 'expense' && state.creditCards.length > 0 && (
                    <optgroup label="Cartões de crédito">
                      {state.creditCards.map((card) => (
                        <option key={card.id} value={card.id}>
                          {card.name} (Cartão)
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>
            </div>

            {editRecError && <p className="text-xs text-negative">{editRecError}</p>}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={savingEditRec}
                onClick={() => setEditingRule(null)}
                className="px-3.5 py-2 rounded-lg text-xs font-medium text-ink-secondary hover:bg-surface-subtle transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingEditRec}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-action-primary hover:bg-action-primary-hover disabled:opacity-40 text-white text-xs font-medium transition-colors cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
                {savingEditRec ? 'Salvando...' : 'Salvar alterações'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MATERIALIZE TO EXTRATO CONFIRMATION MODAL (FV-028) */}
      {materializingRule && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="materialize-modal-title"
          onClick={() => !materializing && setMaterializingRule(null)}
        >
          <form
            onSubmit={handleConfirmMaterialize}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-surface border border-hairline p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="materialize-modal-title"
                  className="text-sm font-semibold text-ink-primary"
                >
                  Confirmar lançamento no extrato
                </h3>
                <p className="text-[11px] text-ink-secondary mt-0.5">
                  Revise ou ajuste os dados de{' '}
                  <strong className="text-ink-primary">{formatMonthFull(selectedMonth)}</strong>{' '}
                  antes de enviar ao extrato.
                </p>
              </div>
              <button
                type="button"
                disabled={materializing}
                onClick={() => setMaterializingRule(null)}
                className="p-1 rounded-md text-ink-muted hover:text-ink-primary hover:bg-surface-subtle cursor-pointer"
                title="Fechar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="mat-desc"
                  className="block text-[11px] font-medium text-ink-secondary mb-1"
                >
                  Descrição
                </label>
                <input
                  id="mat-desc"
                  autoFocus
                  required
                  value={matDesc}
                  onChange={(e) => setMatDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary outline-none transition-colors"
                />
              </div>

              <div>
                <label
                  htmlFor="mat-amount"
                  className="block text-[11px] font-medium text-ink-secondary mb-1"
                >
                  Valor efetivo (R$)
                </label>
                <input
                  id="mat-amount"
                  required
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={matAmount}
                  onChange={(e) => setMatAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary tabular-nums outline-none transition-colors"
                />
              </div>

              <div>
                <label
                  htmlFor="mat-date"
                  className="block text-[11px] font-medium text-ink-secondary mb-1"
                >
                  Data do lançamento
                </label>
                <input
                  id="mat-date"
                  required
                  type="date"
                  value={matDate}
                  onChange={(e) => setMatDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary outline-none transition-colors"
                />
              </div>

              <div>
                <label
                  htmlFor="mat-source"
                  className="block text-[11px] font-medium text-ink-secondary mb-1"
                >
                  Conta / Cartão
                </label>
                <select
                  id="mat-source"
                  value={matSource}
                  onChange={(e) => setMatSource(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary outline-none transition-colors"
                >
                  {state.accounts.length > 0 && (
                    <optgroup label="Contas bancárias">
                      {state.accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {materializingRule.type === 'expense' && state.creditCards.length > 0 && (
                    <optgroup label="Cartões de crédito">
                      {state.creditCards.map((card) => (
                        <option key={card.id} value={card.id}>
                          {card.name} (Cartão)
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              <div>
                <label
                  htmlFor="mat-cat"
                  className="block text-[11px] font-medium text-ink-secondary mb-1"
                >
                  Categoria
                </label>
                <select
                  id="mat-cat"
                  value={matCat}
                  onChange={(e) => setMatCat(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary outline-none transition-colors"
                >
                  {state.categories
                    .filter((c) => c.type === materializingRule.type)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>

              {materializingRule.type === 'expense' &&
                state.creditCards.some((c) => c.id === matSource) && (
                  <div>
                    <label
                      htmlFor="mat-billing-month"
                      className="block text-[11px] font-medium text-ink-secondary mb-1"
                    >
                      Mês da fatura
                    </label>
                    <input
                      id="mat-billing-month"
                      type="month"
                      required
                      value={matBillingMonth}
                      onChange={(e) => setMatBillingMonth(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary outline-none transition-colors"
                    />
                  </div>
                )}

              <div>
                <label
                  htmlFor="mat-status"
                  className="block text-[11px] font-medium text-ink-secondary mb-1"
                >
                  Status no extrato
                </label>
                <select
                  id="mat-status"
                  value={matStatus}
                  onChange={(e) => setMatStatus(e.target.value as Transaction['status'])}
                  className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary outline-none transition-colors"
                >
                  <option value="cleared">Efetivado (atualiza saldo)</option>
                  <option value="pending">Pendente (apenas previsto)</option>
                </select>
              </div>
            </div>

            {matError && <p className="text-xs text-negative">{matError}</p>}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={materializing}
                onClick={() => setMaterializingRule(null)}
                className="px-3.5 py-2 rounded-lg text-xs font-medium text-ink-secondary hover:bg-surface-subtle transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={materializing}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-action-primary hover:bg-action-primary-hover disabled:opacity-40 text-white text-xs font-medium transition-colors cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {materializing ? 'Lançando...' : 'Lançar no extrato'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
