import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  CreditCard as CardIcon,
  Landmark,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  StickyNote,
  Trash2,
  Upload,
  Utensils,
} from 'lucide-react';
import { useFinance } from '../../store/FinanceContext';
import {
  formatBRL,
  formatDateBR,
  formatMonthFull,
  formatMonthLabel,
  getMonthKey,
} from '../../engine/formatters';
import {
  buildInstallmentGroups,
  computeInstallmentPortfolioSummary,
  getTransactionMonthKey,
  InstallmentGroupSummary,
  matchesSourceFilter,
  SourceFilterValue,
} from '../../engine/installments';
import { AccountType, Transaction } from '../../types/finance';
import { InfoTooltip } from '../ui/InfoTooltip';
import { Money } from '../ui/Money';

interface TransactionsViewProps {
  onOpenQuickAdd: () => void;
  onEditTransaction: (tx: Transaction) => void;
}

type GroupedTableRow =
  | { kind: 'single'; sortDate: string; tx: Transaction }
  | { kind: 'group'; sortDate: string; group: InstallmentGroupSummary };

const ACCOUNT_TYPE_SHORT: Record<AccountType, string> = {
  checking: 'Corrente',
  benefit: 'VA/VR',
  savings: 'Reserva',
  investment: 'Investimento',
  cash: 'Dinheiro',
  debt: 'Passivo',
};

export const TransactionsView: React.FC<TransactionsViewProps> = ({
  onOpenQuickAdd,
  onEditTransaction,
}) => {
  const { state, deleteTransaction, toggleTransactionStatus, importCSVTransactions } = useFinance();
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<SourceFilterValue>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const hasActiveFilters =
    search.trim() !== '' ||
    sourceFilter !== 'all' ||
    typeFilter !== 'all' ||
    monthFilter !== 'all' ||
    categoryFilter !== 'all';

  const resetFilters = () => {
    setSearch('');
    setSourceFilter('all');
    setTypeFilter('all');
    setMonthFilter('all');
    setCategoryFilter('all');
  };

  const toggleGroupExpand = (groupId: string) => {
    setExpandedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  };

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    set.add(getMonthKey(new Date()));
    for (const tx of state.transactions) {
      set.add(getTransactionMonthKey(tx));
    }
    return Array.from(set).sort().reverse();
  }, [state.transactions]);

  const matchesTextSearch = (tx: Transaction, query: string): boolean => {
    if (!query) return true;
    const catName =
      state.categories.find((c) => c.id === tx.categoryId)?.name.toLowerCase() || '';
    const acc = state.accounts.find((a) => a.id === tx.accountId);
    const toAcc = state.accounts.find((a) => a.id === tx.toAccountId);
    const card = state.creditCards.find((c) => c.id === tx.creditCardId);
    const sourceText = [
      acc
        ? `${acc.name} ${acc.institution} ${acc.type === 'benefit' ? 'va vr cartão alimentação benefício' : ''}`
        : '',
      toAcc ? `${toAcc.name} ${toAcc.institution}` : '',
      card ? `${card.name} ${card.institution} cartão crédito` : '',
    ]
      .join(' ')
      .toLowerCase();
    const notesText = (tx.notes || '').toLowerCase();
    return (
      tx.description.toLowerCase().includes(query) ||
      notesText.includes(query) ||
      catName.includes(query) ||
      sourceText.includes(query)
    );
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.transactions
      .filter((tx) => {
        if (!matchesSourceFilter(tx, sourceFilter)) return false;
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        if (categoryFilter !== 'all' && tx.categoryId !== categoryFilter) return false;
        if (monthFilter !== 'all' && getTransactionMonthKey(tx) !== monthFilter) return false;
        if (q && !matchesTextSearch(tx, q)) return false;
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [
    state.transactions,
    state.categories,
    state.accounts,
    state.creditCards,
    search,
    sourceFilter,
    typeFilter,
    monthFilter,
    categoryFilter,
  ]);

  const allInstallmentGroups = useMemo(
    () => buildInstallmentGroups(state.transactions),
    [state.transactions]
  );

  const filteredInstallmentGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allInstallmentGroups.filter((group) => {
      const sample = group.installments[0];
      if (!sample) return false;
      if (!matchesSourceFilter(sample, sourceFilter)) return false;
      if (typeFilter !== 'all' && group.type !== typeFilter) return false;
      if (categoryFilter !== 'all' && group.categoryId !== categoryFilter) return false;
      if (
        monthFilter !== 'all' &&
        !group.installments.some((tx) => getTransactionMonthKey(tx) === monthFilter)
      ) {
        return false;
      }
      if (q) {
        const matchesGroupDesc = group.description.toLowerCase().includes(q);
        const matchesAnyItem = group.installments.some((tx) => matchesTextSearch(tx, q));
        if (!matchesGroupDesc && !matchesAnyItem) return false;
      }
      return true;
    });
  }, [
    allInstallmentGroups,
    sourceFilter,
    typeFilter,
    categoryFilter,
    monthFilter,
    search,
    state.categories,
    state.accounts,
    state.creditCards,
  ]);

  const groupedTableRows = useMemo<GroupedTableRow[]>(() => {
    const rows: GroupedTableRow[] = [];

    for (const tx of filtered) {
      if (!tx.installmentGroupId) {
        rows.push({ kind: 'single', sortDate: tx.date, tx });
      }
    }

    for (const group of filteredInstallmentGroups) {
      rows.push({ kind: 'group', sortDate: group.purchaseDate, group });
    }

    return rows.sort((a, b) => b.sortDate.localeCompare(a.sortDate));
  }, [filtered, filteredInstallmentGroups]);

  const installmentSummary = useMemo(
    () => computeInstallmentPortfolioSummary(filteredInstallmentGroups),
    [filteredInstallmentGroups]
  );

  const totals = useMemo(() => {
    const benefitIds = new Set(
      state.accounts.filter((a) => a.type === 'benefit').map((a) => a.id)
    );
    const income = filtered.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
    const expense = filtered.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
    const benefitSpent = filtered
      .filter((t) => t.type === 'expense' && t.accountId && benefitIds.has(t.accountId))
      .reduce((s, t) => s + t.amount, 0);
    return { income, expense, net: income - expense, benefitSpent };
  }, [filtered, state.accounts]);

  const handleCSVUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const count = importCSVTransactions(text, state.accounts[0]?.id || 'acc_itau');
      setImportFeedback(
        count > 0
          ? `${count} lançamentos importados com sucesso.`
          : 'Nenhum lançamento válido encontrado. Use colunas: data;descrição;valor'
      );
      setTimeout(() => setImportFeedback(null), 5000);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const renderOriginBadge = (creditCardId?: string, accountId?: string) => {
    const card = state.creditCards.find((c) => c.id === creditCardId);
    const acc = state.accounts.find((a) => a.id === accountId);

    if (card) {
      return (
        <span className="inline-flex items-center gap-1.5">
          <CardIcon className="h-3.5 w-3.5 text-ink-muted shrink-0" />
          <span className="truncate">{card.name}</span>
        </span>
      );
    }
    if (acc?.type === 'benefit') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-warning-bg text-warning text-[11px] font-medium">
          <Utensils className="h-3 w-3 shrink-0" />
          {acc.name}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5">
        <Landmark className="h-3.5 w-3.5 text-ink-muted shrink-0" />
        <span className="truncate">{acc?.name || 'Conta'}</span>
      </span>
    );
  };

  const renderProgressBar = (group: InstallmentGroupSummary) => {
    const progressPct =
      group.totalInstallments > 0
        ? Math.min(100, Math.round((group.paidCount / group.totalInstallments) * 100))
        : 0;

    return (
      <div className="min-w-[120px] max-w-[155px]">
        <div className="flex items-center justify-between gap-2 text-[11px] mb-1.5">
          <span className="font-medium text-ink-primary tabular-nums">
            {group.paidCount}/{group.totalInstallments} pagas
          </span>
          <span
            className={`text-[10px] font-semibold tabular-nums ${
              group.isCompleted ? 'text-positive' : 'text-projection'
            }`}
          >
            {progressPct}%
          </span>
        </div>
        <div className="h-2 w-full rounded-full bg-surface-subtle overflow-hidden ring-1 ring-inset ring-hairline/60">
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              group.isCompleted ? 'bg-positive' : 'bg-projection'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="mt-1 flex items-center justify-between text-[10px] text-ink-muted tabular-nums">
          <span>
            {group.isCompleted
              ? 'Quitado'
              : `Faltam ${group.remainingCount}`}
          </span>
          <span>Até {formatMonthLabel(group.endMonth)}</span>
        </div>
      </div>
    );
  };

  const renderInstallmentAccordionRows = (group: InstallmentGroupSummary) => (
    <>
      {group.installments.map((tx) => {
        const txMonth = getTransactionMonthKey(tx);
        const isHighlighted = monthFilter !== 'all' && txMonth === monthFilter;
        return (
          <tr
            key={tx.id}
            className={`group/child transition-colors ${
              isHighlighted
                ? 'bg-projection-bg/35'
                : 'bg-canvas/60 hover:bg-surface-hover/80'
            }`}
          >
            <td className="py-2.5 pl-9 pr-3 text-ink-muted tabular-nums whitespace-nowrap align-middle border-l-2 border-projection/40">
              <span className="text-xs text-ink-secondary">{formatDateBR(tx.date)}</span>
              <span className="block text-[10px] text-ink-muted">
                Fatura {formatMonthLabel(txMonth)}
              </span>
            </td>
            <td className="py-2.5 px-3 align-middle">
              <div className="inline-flex items-center gap-2">
                <span className="px-1.5 py-0.5 rounded bg-surface border border-hairline text-[10px] font-medium text-ink-secondary tabular-nums">
                  {tx.installmentNumber ?? '?'}/{group.totalInstallments}
                </span>
                <span className="text-xs text-ink-secondary">
                  {formatMonthFull(txMonth)}
                </span>
              </div>
            </td>
            <td className="py-2.5 px-3 text-ink-muted/60 align-middle" />
            <td className="py-2.5 px-3 text-ink-muted/60 align-middle" />
            <td className="py-2.5 px-3 whitespace-nowrap align-middle">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleTransactionStatus(tx.id);
                }}
                title="Alternar status da parcela"
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium cursor-pointer transition-colors ${
                  tx.status === 'cleared'
                    ? 'bg-positive-bg text-positive'
                    : 'bg-warning-bg text-warning'
                }`}
              >
                {tx.status === 'cleared' ? (
                  <CheckCircle2 className="h-3 w-3" />
                ) : (
                  <Clock className="h-3 w-3" />
                )}
                {tx.status === 'cleared' ? 'Efetivado' : 'Pendente'}
              </button>
            </td>
            <td className="py-2.5 px-3 text-right whitespace-nowrap align-middle">
              <Money
                value={tx.type === 'income' ? tx.amount : -tx.amount}
                showSign={tx.type === 'income'}
                size="sm"
                className="text-ink-primary"
              />
            </td>
            <td
              className={`sticky right-0 z-10 py-2.5 pl-2 pr-3 text-right whitespace-nowrap align-middle border-l border-hairline/60 transition-colors ${
                isHighlighted ? 'bg-projection-bg' : 'bg-canvas group-hover/child:bg-surface-hover'
              }`}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEditTransaction(tx);
                }}
                title="Editar parcela"
                className="p-1.5 rounded-lg text-ink-muted opacity-70 group-hover/child:opacity-100 hover:text-ink-primary hover:bg-surface-subtle transition-all cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            </td>
          </tr>
        );
      })}
    </>
  );

  return (
    <div className="space-y-7">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink-primary">Extrato</h1>
          <p className="text-xs text-ink-secondary mt-1">
            Histórico unificado de contas, PIX e parcelas de cartão de crédito
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleCSVUpload}
            className="hidden"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-surface border border-hairline hover:bg-surface-subtle text-ink-primary text-xs font-medium transition-colors cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5 text-ink-secondary" />
            Importar CSV
          </button>
          <button
            onClick={onOpenQuickAdd}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-action-primary hover:bg-action-primary-hover text-white text-xs font-medium transition-colors cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Novo lançamento
          </button>
        </div>
      </div>

      {importFeedback && (
        <div className="px-4 py-3 rounded-xl bg-positive-bg border border-positive-border text-xs text-positive">
          {importFeedback}
        </div>
      )}

      {/* Filter Bar */}
      <div className="p-4 rounded-2xl bg-surface border border-hairline space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <div>
            <label htmlFor="tx-search" className="block text-[11px] font-medium text-ink-secondary mb-1">
              Buscar
            </label>
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="tx-search"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Descrição, observação ou categoria..."
                className="w-full pl-8 pr-3 py-2 rounded-lg bg-canvas border border-hairline text-xs text-ink-primary placeholder-ink-muted outline-none focus:border-projection focus:bg-surface transition-colors"
              />
            </div>
          </div>

          <div>
            <label htmlFor="tx-source" className="block text-[11px] font-medium text-ink-secondary mb-1">
              Conta ou Cartão
            </label>
            <select
              id="tx-source"
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as SourceFilterValue)}
              className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-xs text-ink-primary outline-none focus:border-projection focus:bg-surface transition-colors"
            >
              <option value="all">Todas as contas e cartões</option>
              <option value="all_accounts">Todas as contas</option>
              <option value="all_cards">Todos os cartões</option>
              {state.accounts.length > 0 && (
                <optgroup label="Contas">
                  {state.accounts.map((acc) => (
                    <option key={acc.id} value={`acc:${acc.id}`}>
                      {acc.name} ({ACCOUNT_TYPE_SHORT[acc.type]})
                    </option>
                  ))}
                </optgroup>
              )}
              {state.creditCards.length > 0 && (
                <optgroup label="Cartões de Crédito">
                  {state.creditCards.map((card) => (
                    <option key={card.id} value={`card:${card.id}`}>
                      {card.name} — {card.institution}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div>
            <label htmlFor="tx-month" className="block text-[11px] font-medium text-ink-secondary mb-1">
              Mês
            </label>
            <select
              id="tx-month"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-xs text-ink-primary outline-none focus:border-projection focus:bg-surface transition-colors"
            >
              <option value="all">Todos os meses</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {formatMonthFull(m)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="tx-category" className="block text-[11px] font-medium text-ink-secondary mb-1">
              Categoria
            </label>
            <select
              id="tx-category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-xs text-ink-primary outline-none focus:border-projection focus:bg-surface transition-colors"
            >
              <option value="all">Todas as categorias</option>
              {state.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="block text-[11px] font-medium text-ink-secondary mb-1">Tipo</span>
            <div className="flex rounded-lg bg-surface-subtle p-1">
              {(['all', 'income', 'expense'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`flex-1 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    typeFilter === t
                      ? 'bg-surface text-ink-primary shadow-xs'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {t === 'all' ? 'Todos' : t === 'income' ? 'Receitas' : 'Despesas'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {hasActiveFilters && (
          <div className="flex items-center justify-end pt-1 border-t border-hairline/70">
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-ink-secondary hover:text-ink-primary transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              Limpar filtros
            </button>
          </div>
        )}
      </div>

      {/* Installments KPI Summary Cards */}
      {filteredInstallmentGroups.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-2xl bg-surface border border-hairline">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-ink-secondary">
                Total restante em parcelas
              </span>
              <InfoTooltip metricKey="installmentsRemaining" />
            </div>
            <p className="mt-2 text-lg font-semibold text-ink-primary tabular-nums">
              {formatBRL(installmentSummary.totalCommittedRemaining)}
            </p>
            <p className="mt-1 text-[11px] text-ink-muted">
              Soma das parcelas pendentes nos grupos exibidos
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-surface border border-hairline">
            <span className="text-[11px] font-medium text-ink-secondary">
              Parcelamentos ativos
            </span>
            <p className="mt-2 text-lg font-semibold text-ink-primary tabular-nums">
              {installmentSummary.activeGroupCount}
            </p>
            <p className="mt-1 text-[11px] text-ink-muted">
              {installmentSummary.completedGroupCount > 0
                ? `${installmentSummary.completedGroupCount} já quitado(s) no filtro`
                : 'Nenhum parcelamento quitado no filtro'}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-surface border border-hairline">
            <span className="text-[11px] font-medium text-ink-secondary">
              Compromisso mensal
            </span>
            <p className="mt-2 text-lg font-semibold text-projection tabular-nums">
              {formatBRL(installmentSummary.monthlyCommitment)}
            </p>
            <p className="mt-1 text-[11px] text-ink-muted">
              Valor mensal somado das parcelas em andamento
            </p>
          </div>
        </div>
      )}

      {/* Inline Filtered Totals */}
      <div className="flex flex-wrap items-center gap-6 px-2 text-xs">
        <span className="text-ink-secondary">
          Entradas:{' '}
          <strong className="text-positive tabular-nums">+{formatBRL(totals.income)}</strong>
        </span>
        <span className="text-ink-secondary">
          Saídas:{' '}
          <strong className="text-ink-primary tabular-nums">−{formatBRL(totals.expense)}</strong>
        </span>
        <span className="inline-flex items-center gap-1.5 text-ink-secondary">
          <span>
            Saldo do filtro ({filtered.length} itens):{' '}
            <strong
              className={`tabular-nums ${totals.net >= 0 ? 'text-positive' : 'text-negative'}`}
            >
              {totals.net >= 0 ? '+' : '−'}
              {formatBRL(Math.abs(totals.net))}
            </strong>
          </span>
          <InfoTooltip metricKey="filteredTotals" />
        </span>
        {totals.benefitSpent > 0 && (
          <span className="inline-flex items-center gap-1.5 text-ink-secondary">
            <Utensils className="h-3 w-3 text-warning" />
            Cartão alimentação:{' '}
            <strong className="text-warning tabular-nums">{formatBRL(totals.benefitSpent)}</strong>
          </span>
        )}
      </div>

      {/* Grouped Accordion Table (Agrupado por parcelas) */}
      <div className="rounded-2xl bg-surface border border-hairline overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-hairline text-[11px] font-medium text-ink-muted">
                  <th className="py-3 pl-4 pr-3 font-medium">Data</th>
                  <th className="py-3 px-3 font-medium">Descrição</th>
                  <th className="py-3 px-3 font-medium">Categoria</th>
                  <th className="py-3 px-3 font-medium">Origem</th>
                  <th className="py-3 px-3 font-medium">Status / Progresso</th>
                  <th className="py-3 px-3 font-medium text-right">Valor</th>
                  <th className="sticky right-0 z-10 bg-surface py-3 pl-2 pr-3 font-medium text-right w-20 border-l border-hairline/60">
                    Ações
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline text-xs">
                {groupedTableRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-ink-muted">
                      <p>Nenhuma transação encontrada para os filtros selecionados.</p>
                      {hasActiveFilters && (
                        <button
                          type="button"
                          onClick={resetFilters}
                          className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-subtle hover:bg-hairline text-ink-primary text-xs font-medium transition-colors cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Limpar filtros
                        </button>
                      )}
                    </td>
                  </tr>
                ) : (
                  groupedTableRows.map((row) => {
                    if (row.kind === 'single') {
                      const tx = row.tx;
                      const cat = state.categories.find((c) => c.id === tx.categoryId);
                      return (
                        <tr key={tx.id} className="group h-16 hover:bg-surface-hover transition-colors">
                          <td className="py-3 pl-4 pr-3 text-ink-secondary tabular-nums whitespace-nowrap align-middle">
                            <div className="inline-flex items-center gap-1.5">
                              <span
                                aria-hidden="true"
                                className="p-0.5 rounded text-ink-muted opacity-25 select-none"
                              >
                                <ChevronRight className="h-3.5 w-3.5" />
                              </span>
                              <div>
                                <span>{formatDateBR(tx.date)}</span>
                                {tx.billingMonth && (
                                  <span className="block text-[10px] text-ink-muted">
                                    Fatura {tx.billingMonth}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 font-medium text-ink-primary max-w-[220px]">
                            <div className="truncate" title={tx.description}>
                              <span>{tx.description}</span>
                            </div>
                            {tx.notes && (
                              <p
                                title={tx.notes}
                                className="mt-0.5 flex items-center gap-1 max-w-full text-[11px] font-normal text-ink-muted"
                              >
                                <StickyNote className="h-3 w-3 shrink-0 text-ink-muted/80" />
                                <span className="truncate">{tx.notes}</span>
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-3 text-ink-secondary whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className="h-2 w-2 rounded-full opacity-80 shrink-0"
                                style={{ backgroundColor: cat?.color || '#94949C' }}
                              />
                              {cat?.name || 'Geral'}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-ink-secondary max-w-[160px]">
                            {renderOriginBadge(tx.creditCardId, tx.accountId)}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => toggleTransactionStatus(tx.id)}
                              title="Alternar status"
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium cursor-pointer transition-colors ${
                                tx.status === 'cleared'
                                  ? 'bg-positive-bg text-positive'
                                  : 'bg-warning-bg text-warning'
                              }`}
                            >
                              {tx.status === 'cleared' ? (
                                <CheckCircle2 className="h-3 w-3" />
                              ) : (
                                <Clock className="h-3 w-3" />
                              )}
                              {tx.status === 'cleared' ? 'Efetivado' : 'Pendente'}
                            </button>
                          </td>
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <Money
                              value={tx.type === 'income' ? tx.amount : -tx.amount}
                              showSign={tx.type === 'income'}
                              size="md"
                              className={tx.type === 'income' ? 'text-positive' : 'text-ink-primary'}
                            />
                          </td>
                          <td className="sticky right-0 z-10 bg-surface group-hover:bg-surface-hover py-3 pl-2 pr-3 text-right whitespace-nowrap border-l border-hairline/60 transition-colors">
                            <div className="inline-flex items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => onEditTransaction(tx)}
                                title="Editar lançamento"
                                className="p-1.5 rounded-lg text-ink-muted opacity-70 group-hover:opacity-100 hover:text-ink-primary hover:bg-surface-subtle transition-all cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteTransaction(tx.id, false)}
                                title="Excluir lançamento"
                                className="p-1.5 rounded-lg text-ink-muted opacity-70 group-hover:opacity-100 hover:text-negative hover:bg-negative-bg transition-all cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    }

                    const group = row.group;
                    const isExpanded = Boolean(expandedGroups[group.groupId]);
                    const cat = state.categories.find((c) => c.id === group.categoryId);
                    const firstTx = group.installments[0];

                    return (
                      <React.Fragment key={group.groupId}>
                        <tr
                          onClick={() => toggleGroupExpand(group.groupId)}
                          className={`group h-16 cursor-pointer transition-colors ${
                            isExpanded
                              ? 'bg-projection-bg/25'
                              : 'hover:bg-surface-hover'
                          }`}
                        >
                          <td className="py-3 pl-4 pr-3 text-ink-secondary tabular-nums whitespace-nowrap align-middle">
                            <div className="inline-flex items-center gap-1.5">
                              <span
                                aria-hidden="true"
                                className="p-0.5 rounded text-ink-muted group-hover:text-ink-primary transition-colors"
                              >
                                {isExpanded ? (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronRight className="h-3.5 w-3.5" />
                                )}
                              </span>
                              <div>
                                <span>{formatDateBR(group.purchaseDate)}</span>
                                <span className="block text-[10px] text-ink-muted">
                                  {formatMonthLabel(group.startMonth)} → {formatMonthLabel(group.endMonth)}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 font-medium text-ink-primary max-w-[220px]">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate max-w-full" title={group.description}>
                                {group.description}
                              </span>
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-surface-subtle text-ink-secondary tabular-nums">
                                {group.totalInstallments}x
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded-full text-[10px] font-medium ${
                                  group.isCompleted
                                    ? 'bg-positive-bg text-positive'
                                    : 'bg-projection-bg text-projection'
                                }`}
                              >
                                {group.isCompleted ? 'Quitado' : 'Em andamento'}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-ink-secondary whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className="h-2 w-2 rounded-full opacity-80 shrink-0"
                                style={{ backgroundColor: cat?.color || '#94949C' }}
                              />
                              {cat?.name || 'Geral'}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-ink-secondary max-w-[160px]">
                            {renderOriginBadge(group.creditCardId, group.accountId)}
                          </td>
                          <td className="py-3 px-3">{renderProgressBar(group)}</td>
                          <td className="py-3 px-3 text-right whitespace-nowrap tabular-nums">
                            <div className="font-semibold text-ink-primary">
                              {group.totalInstallments}x de {formatBRL(group.installmentAmount)}
                            </div>
                            <div className="text-[10px] text-ink-muted">
                              Total {formatBRL(group.totalAmount)}
                              {!group.isCompleted && (
                                <> · Restam {formatBRL(group.remainingAmount)}</>
                              )}
                            </div>
                          </td>
                          <td
                            className={`sticky right-0 z-10 py-3 pl-2 pr-3 text-right whitespace-nowrap border-l border-hairline/60 transition-colors ${
                              isExpanded
                                ? 'bg-projection-bg'
                                : 'bg-surface group-hover:bg-surface-hover'
                            }`}
                            onClick={(e) => e.stopPropagation()}
                          >
                            {firstTx && (
                              <div className="inline-flex items-center gap-0.5">
                                <button
                                  type="button"
                                  onClick={() => onEditTransaction(firstTx)}
                                  title="Editar parcelamento"
                                  className="p-1.5 rounded-lg text-ink-muted opacity-70 group-hover:opacity-100 hover:text-ink-primary hover:bg-surface-subtle transition-all cursor-pointer"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteTransaction(firstTx.id, true)}
                                  title="Excluir todas as parcelas"
                                  className="p-1.5 rounded-lg text-ink-muted opacity-70 group-hover:opacity-100 hover:text-negative hover:bg-negative-bg transition-all cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                        {isExpanded && renderInstallmentAccordionRows(group)}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
    </div>
  );
};
