import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  CreditCard as CardIcon,
  Landmark,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useFinance } from '../../store/FinanceContext';
import { formatBRL, formatDateBR, formatMonthFull, getMonthKey } from '../../engine/formatters';
import { Money } from '../ui/Money';

interface TransactionsViewProps {
  onOpenQuickAdd: () => void;
}

export const TransactionsView: React.FC<TransactionsViewProps> = ({ onOpenQuickAdd }) => {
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
          if (!tx.description.toLowerCase().includes(q) && !catName.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [state.transactions, state.categories, search, typeFilter, monthFilter, categoryFilter]);

  const totals = useMemo(() => {
    const income = filtered.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
    const expense = filtered.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
    return { income, expense, net: income - expense };
  }, [filtered]);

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
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#18181B]">Extrato</h1>
          <p className="text-xs text-[#63636B] mt-1">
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
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-[#E5E5E0] hover:bg-[#F2F2EE] text-[#3F3F46] text-xs font-medium transition-colors cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            Importar CSV
          </button>
          <button
            onClick={onOpenQuickAdd}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1F2937] hover:bg-[#111827] text-white text-xs font-medium transition-colors cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Novo lançamento
          </button>
        </div>
      </div>

      {importFeedback && (
        <div className="px-4 py-3 rounded-xl bg-[#EDF6F2] border border-[#CBE5D9] text-xs text-[#1F6E52]">
          {importFeedback}
        </div>
      )}

      {/* Filter Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-4 rounded-2xl bg-white border border-[#EAEAE6]">
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-[#94949C] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar descrição ou categoria..."
            className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] text-xs text-[#18181B] placeholder-[#94949C] outline-none focus:border-[#2B5F8A] focus:bg-white"
          />
        </div>

        <select
          value={monthFilter}
          onChange={(e) => setMonthFilter(e.target.value)}
          className="px-3 py-2 rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] text-xs text-[#18181B] outline-none"
        >
          <option value="all">Todos os meses</option>
          {availableMonths.map((m) => (
            <option key={m} value={m}>
              {formatMonthFull(m)}
            </option>
          ))}
        </select>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] text-xs text-[#18181B] outline-none"
        >
          <option value="all">Todas as categorias</option>
          {state.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <div className="flex rounded-lg bg-[#EFEFEA] p-0.5">
          {(['all', 'income', 'expense'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTypeFilter(t)}
              className={`flex-1 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                typeFilter === t ? 'bg-white text-[#18181B] shadow-xs' : 'text-[#63636B]'
              }`}
            >
              {t === 'all' ? 'Todos' : t === 'income' ? 'Receitas' : 'Despesas'}
            </button>
          ))}
        </div>
      </div>

      {/* Inline Filtered Totals */}
      <div className="flex flex-wrap items-center gap-6 px-2 text-xs">
        <span className="text-[#63636B]">
          Entradas:{' '}
          <strong className="text-[#1F6E52] tabular-nums">+{formatBRL(totals.income)}</strong>
        </span>
        <span className="text-[#63636B]">
          Saídas:{' '}
          <strong className="text-[#18181B] tabular-nums">−{formatBRL(totals.expense)}</strong>
        </span>
        <span className="text-[#63636B]">
          Saldo do filtro ({filtered.length} itens):{' '}
          <strong
            className={`tabular-nums ${totals.net >= 0 ? 'text-[#1F6E52]' : 'text-[#B4433B]'}`}
          >
            {totals.net >= 0 ? '+' : '−'}
            {formatBRL(Math.abs(totals.net))}
          </strong>
        </span>
      </div>

      {/* Clean Workhorse Table */}
      <div className="rounded-2xl bg-white border border-[#EAEAE6] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#EFEFEA] text-[11px] font-medium text-[#94949C]">
                <th className="py-3 px-5 font-medium">Data</th>
                <th className="py-3 px-4 font-medium">Descrição</th>
                <th className="py-3 px-4 font-medium">Categoria</th>
                <th className="py-3 px-4 font-medium">Origem</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-5 font-medium text-right">Valor</th>
                <th className="py-3 px-4 font-medium text-right w-12" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2F2EE] text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-[#94949C]">
                    Nenhuma transação encontrada para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                filtered.map((tx) => {
                  const cat = state.categories.find((c) => c.id === tx.categoryId);
                  const acc = state.accounts.find((a) => a.id === tx.accountId);
                  const card = state.creditCards.find((c) => c.id === tx.creditCardId);
                  return (
                    <tr key={tx.id} className="group hover:bg-[#FAF9F6] transition-colors">
                      <td className="py-3.5 px-5 text-[#63636B] tabular-nums whitespace-nowrap">
                        {formatDateBR(tx.date)}
                        {tx.billingMonth && (
                          <span className="block text-[10px] text-[#94949C]">
                            Fatura {tx.billingMonth}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-medium text-[#18181B]">
                        <span>{tx.description}</span>
                        {tx.totalInstallments && (
                          <span className="ml-2 text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#F2F2EE] text-[#63636B]">
                            {tx.installmentNumber}/{tx.totalInstallments}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-[#63636B]">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 rounded-full opacity-80"
                            style={{ backgroundColor: cat?.color || '#94949C' }}
                          />
                          {cat?.name || 'Geral'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-[#63636B]">
                        {card ? (
                          <span className="inline-flex items-center gap-1.5">
                            <CardIcon className="h-3.5 w-3.5 text-[#94949C]" />
                            {card.name}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5">
                            <Landmark className="h-3.5 w-3.5 text-[#94949C]" />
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
                              ? 'bg-[#EDF6F2] text-[#1F6E52]'
                              : 'bg-[#FBF6EC] text-[#9A671A]'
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
                          className={tx.type === 'income' ? 'text-[#1F6E52]' : 'text-[#18181B]'}
                        />
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          onClick={() => deleteTransaction(tx.id, Boolean(tx.installmentGroupId))}
                          title={
                            tx.installmentGroupId
                              ? 'Excluir todas as parcelas'
                              : 'Excluir lançamento'
                          }
                          className="p-1.5 rounded-lg text-[#94949C] opacity-40 group-hover:opacity-100 hover:text-[#B4433B] hover:bg-[#FDF2F1] transition-all cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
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
