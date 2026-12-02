import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  CreditCard as CardIcon,
  Landmark,
  Pencil,
  Plus,
  Search,
  StickyNote,
  Trash2,
  Upload,
  Utensils,
} from 'lucide-react';
import { useFinance } from '../../store/FinanceContext';
import { formatBRL, formatDateBR, formatMonthFull, getMonthKey } from '../../engine/formatters';
import { Transaction } from '../../types/finance';
import { InfoTooltip } from '../ui/InfoTooltip';
import { Money } from '../ui/Money';

interface TransactionsViewProps {
  onOpenQuickAdd: () => void;
  onEditTransaction: (tx: Transaction) => void;
}

export const TransactionsView: React.FC<TransactionsViewProps> = ({
  onOpenQuickAdd,
  onEditTransaction,
}) => {
  const { state, deleteTransaction, toggleTransactionStatus, importCSVTransactions } = useFinance();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    set.add(getMonthKey(new Date()));
    for (const tx of state.transactions) {
      set.add(tx.creditCardId ? tx.billingMonth || tx.date.slice(0, 7) : tx.date.slice(0, 7));
    }
    return Array.from(set).sort().reverse();
  }, [state.transactions]);

  const filtered = useMemo(() => {
    return state.transactions
      .filter((tx) => {
        if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
        if (categoryFilter !== 'all' && tx.categoryId !== categoryFilter) return false;
        if (monthFilter !== 'all') {
          const key = tx.creditCardId ? tx.billingMonth || tx.date.slice(0, 7) : tx.date.slice(0, 7);
          if (key !== monthFilter) return false;
        }
        if (search.trim()) {
          const q = search.toLowerCase();
          const catName =
            state.categories.find((c) => c.id === tx.categoryId)?.name.toLowerCase() || '';
          const acc = state.accounts.find((a) => a.id === tx.accountId);
          const card = state.creditCards.find((c) => c.id === tx.creditCardId);
          const sourceText = acc
            ? `${acc.name} ${acc.institution} ${acc.type === 'benefit' ? 'va vr cartão alimentação benefício' : ''}`.toLowerCase()
            : card
              ? `${card.name} ${card.institution} cartão crédito`.toLowerCase()
              : '';
          const notesText = (tx.notes || '').toLowerCase();
          if (
            !tx.description.toLowerCase().includes(q) &&
            !notesText.includes(q) &&
            !catName.includes(q) &&
            !sourceText.includes(q)
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [state.transactions, state.categories, search, typeFilter, monthFilter, categoryFilter]);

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
        <div className="flex items-center gap-2">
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
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end p-4 rounded-2xl bg-surface border border-hairline">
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

      {/* Clean Workhorse Table */}
      <div className="rounded-2xl bg-surface border border-hairline overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-hairline text-[11px] font-medium text-ink-muted">
                <th className="py-3 px-5 font-medium">Data</th>
                <th className="py-3 px-4 font-medium">Descrição</th>
                <th className="py-3 px-4 font-medium">Categoria</th>
                <th className="py-3 px-4 font-medium">Origem</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-5 font-medium text-right">Valor</th>
                <th className="py-3 px-4 font-medium text-right w-20" />
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-ink-muted">
                    Nenhuma transação encontrada para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                filtered.map((tx) => {
                  const cat = state.categories.find((c) => c.id === tx.categoryId);
                  const acc = state.accounts.find((a) => a.id === tx.accountId);
                  const card = state.creditCards.find((c) => c.id === tx.creditCardId);
                  return (
                    <tr key={tx.id} className="group hover:bg-surface-hover transition-colors">
                      <td className="py-3.5 px-5 text-ink-secondary tabular-nums whitespace-nowrap">
                        {formatDateBR(tx.date)}
                        {tx.billingMonth && (
                          <span className="block text-[10px] text-ink-muted">
                            Fatura {tx.billingMonth}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-medium text-ink-primary">
                        <div>
                          <span>{tx.description}</span>
                          {tx.totalInstallments && (
                            <span className="ml-2 text-[10px] font-medium px-1.5 py-0.5 rounded bg-surface-subtle text-ink-secondary">
                              {tx.installmentNumber}/{tx.totalInstallments}
                            </span>
                          )}
                        </div>
                        {tx.notes && (
                          <p
                            title={tx.notes}
                            className="mt-0.5 inline-flex items-center gap-1 max-w-xs text-[11px] font-normal text-ink-muted"
                          >
                            <StickyNote className="h-3 w-3 shrink-0 text-ink-muted/80" />
                            <span className="truncate">{tx.notes}</span>
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-ink-secondary">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 rounded-full opacity-80"
                            style={{ backgroundColor: cat?.color || '#94949C' }}
                          />
                          {cat?.name || 'Geral'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-ink-secondary">
                        {card ? (
                          <span className="inline-flex items-center gap-1.5">
                            <CardIcon className="h-3.5 w-3.5 text-ink-muted" />
                            {card.name}
                          </span>
                        ) : acc?.type === 'benefit' ? (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-warning-bg text-warning text-[11px] font-medium">
                            <Utensils className="h-3 w-3" />
                            {acc.name}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5">
                            <Landmark className="h-3.5 w-3.5 text-ink-muted" />
                            {acc?.name || 'Conta'}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <button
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
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <Money
                          value={tx.type === 'income' ? tx.amount : -tx.amount}
                          showSign={tx.type === 'income'}
                          size="md"
                          className={tx.type === 'income' ? 'text-positive' : 'text-ink-primary'}
                        />
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-0.5">
                          <button
                            onClick={() => onEditTransaction(tx)}
                            title="Editar lançamento"
                            className="p-1.5 rounded-lg text-ink-muted opacity-40 group-hover:opacity-100 hover:text-ink-primary hover:bg-surface-subtle transition-all cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => deleteTransaction(tx.id, Boolean(tx.installmentGroupId))}
                            title={
                              tx.installmentGroupId
                                ? 'Excluir todas as parcelas'
                                : 'Excluir lançamento'
                            }
                            className="p-1.5 rounded-lg text-ink-muted opacity-40 group-hover:opacity-100 hover:text-negative hover:bg-negative-bg transition-all cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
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
