import React, { useEffect, useMemo, useState } from 'react';
import { X, CreditCard as CardIcon, Landmark, Check, Utensils } from 'lucide-react';
import { useFinance } from '../../store/FinanceContext';
import { parseQuickEntry } from '../../engine/quickParser';
import { formatBRL, toISODate } from '../../engine/formatters';
import { Transaction, TransactionType } from '../../types/finance';
import { Money } from '../ui/Money';

interface QuickAddModalProps {
  open: boolean;
  onClose: () => void;
  editingTransaction?: Transaction | null;
}

export const QuickAddModal: React.FC<QuickAddModalProps> = ({
  open,
  onClose,
  editingTransaction = null,
}) => {
  const { state, addTransaction, updateTransaction } = useFinance();
  const isEditing = Boolean(editingTransaction);
  const [mode, setMode] = useState<'smart' | 'form'>('smart');
  const [smartText, setSmartText] = useState('');

  const [type, setType] = useState<TransactionType>('expense');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(toISODate(new Date()));
  const [categoryId, setCategoryId] = useState('cat_food');
  const [paymentSource, setPaymentSource] = useState<string>(state.accounts[0]?.id || '');
  const [installments, setInstallments] = useState(1);
  const [status, setStatus] = useState<'cleared' | 'pending'>('cleared');
  const [notes, setNotes] = useState('');

  const parsed = useMemo(
    () => parseQuickEntry(smartText, state.categories, state.accounts, state.creditCards),
    [smartText, state.categories, state.accounts, state.creditCards]
  );

  useEffect(() => {
    if (!open) return;
    if (editingTransaction) {
      setMode('form');
      setType(editingTransaction.type === 'income' ? 'income' : 'expense');
      setDescription(editingTransaction.description);
      setAmount(String(editingTransaction.amount));
      setDate(editingTransaction.date);
      setCategoryId(editingTransaction.categoryId);
      setPaymentSource(
        editingTransaction.creditCardId ||
          editingTransaction.accountId ||
          state.accounts[0]?.id ||
          ''
      );
      setInstallments(1);
      setStatus(editingTransaction.status);
      setNotes(editingTransaction.notes || '');
    } else {
      setMode('smart');
      setSmartText('');
      setType('expense');
      setDescription('');
      setAmount('');
      setDate(toISODate(new Date()));
      const defaultCat =
        state.categories.find((c) => c.type === 'expense')?.id || state.categories[0]?.id || '';
      setCategoryId(defaultCat);
      setPaymentSource(state.accounts[0]?.id || '');
      setInstallments(1);
      setStatus('cleared');
      setNotes('');
    }
  }, [open, editingTransaction, state.accounts, state.categories]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const isCardSource = state.creditCards.some((c) => c.id === paymentSource);

  const handleSmartSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsed.amount || parsed.amount <= 0) return;
    addTransaction({
      description: parsed.description,
      amount: parsed.amount,
      type: parsed.type,
      date: parsed.date,
      categoryId: parsed.categoryId || state.categories[0].id,
      accountId: parsed.creditCardId ? undefined : parsed.accountId,
      creditCardId: parsed.creditCardId,
      installments: parsed.installments,
      status: 'cleared',
      notes: notes.trim() || undefined,
    });
    setSmartText('');
    setNotes('');
    onClose();
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numVal = parseFloat(amount.replace(',', '.'));
    if (!description.trim() || Number.isNaN(numVal) || numVal <= 0) return;

    const effectiveCardId = isCardSource && type === 'expense' ? paymentSource : undefined;
    const effectiveAccountId = effectiveCardId
      ? undefined
      : isCardSource
        ? state.accounts[0]?.id
        : paymentSource;

    const trimmedNotes = notes.trim() || undefined;

    if (editingTransaction) {
      updateTransaction(editingTransaction.id, {
        description: description.trim(),
        amount: numVal,
        type,
        date,
        categoryId,
        accountId: effectiveAccountId,
        creditCardId: effectiveCardId,
        installments:
          effectiveCardId && !editingTransaction.installmentGroupId ? installments : undefined,
        status,
        notes: trimmedNotes,
      });
    } else {
      addTransaction({
        description: description.trim(),
        amount: numVal,
        type,
        date,
        categoryId,
        accountId: effectiveAccountId,
        creditCardId: effectiveCardId,
        installments: effectiveCardId ? installments : 1,
        status,
        notes: trimmedNotes,
      });
    }

    setDescription('');
    setAmount('');
    setInstallments(1);
    setNotes('');
    onClose();
  };

  const parsedCategory = state.categories.find((c) => c.id === parsed.categoryId);
  const parsedAccount = state.accounts.find((a) => a.id === parsed.accountId);
  const parsedCard = state.creditCards.find((c) => c.id === parsed.creditCardId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-ink-primary/30 backdrop-blur-xs" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg rounded-2xl bg-surface border border-hairline shadow-xl shadow-black/8 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-hairline">
          {isEditing ? (
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-ink-primary">Editar lançamento</h2>
              {editingTransaction?.totalInstallments && (
                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-surface-subtle text-ink-secondary">
                  Parcela {editingTransaction.installmentNumber}/{editingTransaction.totalInstallments}
                </span>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-1 bg-surface-subtle p-1 rounded-lg">
              <button
                type="button"
                onClick={() => setMode('smart')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  mode === 'smart'
                    ? 'bg-surface text-ink-primary shadow-xs'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                Entrada rápida
              </button>
              <button
                type="button"
                onClick={() => setMode('form')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  mode === 'form'
                    ? 'bg-surface text-ink-primary shadow-xs'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                Formulário detalhado
              </button>
            </div>
          )}
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!isEditing && mode === 'smart' ? (
          <form onSubmit={handleSmartSubmit} className="p-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-2">
                Escreva livremente — valor, categoria, conta e parcelas são identificados na hora:
              </label>
              <input
                autoFocus
                type="text"
                value={smartText}
                onChange={(e) => setSmartText(e.target.value)}
                placeholder='Ex: "Notebook 3600 12x cartão" ou "Mercado 185,50 nubank"'
                className="w-full rounded-xl bg-canvas border border-hairline focus:border-projection focus:bg-surface px-4 py-3 text-sm text-ink-primary placeholder-ink-muted outline-none transition-colors"
              />
              <div className="flex flex-wrap gap-1.5 mt-2.5">
                {[
                  'Mercado 240,50 cartão alimentação',
                  'Tênis 600 6x cartão',
                  'Freela site +1800 itau',
                  'Almoço 45 vr',
                ].map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => setSmartText(example)}
                    className="text-[11px] px-2.5 py-1 rounded-full bg-surface-subtle hover:bg-hairline text-ink-secondary hover:text-ink-primary transition-colors cursor-pointer"
                  >
                    {example}
                  </button>
                ))}
              </div>
            </div>

            {smartText.trim().length > 0 && (
              <div className="rounded-xl bg-canvas border border-hairline p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-ink-secondary">Resumo identificado</span>
                  <span
                    className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                      parsed.type === 'income'
                        ? 'bg-positive-bg text-positive'
                        : 'bg-negative-bg text-negative'
                    }`}
                  >
                    {parsed.type === 'income' ? 'Receita' : 'Despesa'}
                  </span>
                </div>
                <div className="flex items-baseline justify-between">
                  <p className="text-sm font-semibold text-ink-primary">{parsed.description}</p>
                  {parsed.amount ? (
                    <Money
                      value={parsed.type === 'income' ? parsed.amount : -parsed.amount}
                      showSign={parsed.type === 'income'}
                      size="md"
                      className={parsed.type === 'income' ? 'text-positive' : 'text-ink-primary'}
                    />
                  ) : (
                    <span className="text-sm font-semibold text-ink-muted">—</span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary pt-1">
                  {parsedCategory && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-surface border border-hairline">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: parsedCategory.color }}
                      />
                      {parsedCategory.name}
                    </span>
                  )}
                  {parsedCard ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-projection-bg text-projection">
                      <CardIcon className="h-3.5 w-3.5" />
                      {parsedCard.name}
                      {parsed.installments > 1 &&
                        ` (${parsed.installments}x de ${formatBRL((parsed.amount || 0) / parsed.installments)})`}
                    </span>
                  ) : (
                    parsedAccount && (
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg ${
                          parsedAccount.type === 'benefit'
                            ? 'bg-warning-bg text-warning'
                            : 'bg-surface border border-hairline'
                        }`}
                      >
                        {parsedAccount.type === 'benefit' ? (
                          <Utensils className="h-3.5 w-3.5" />
                        ) : (
                          <Landmark className="h-3.5 w-3.5 text-ink-muted" />
                        )}
                        {parsedAccount.name}
                      </span>
                    )
                  )}
                </div>
              </div>
            )}

            <div>
              <label htmlFor="quick-notes" className="block text-xs text-ink-secondary mb-1">
                Observação <span className="text-ink-muted">(opcional)</span>
              </label>
              <input
                id="quick-notes"
                type="text"
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex: Compra dividida com amigos, nota fiscal, reembolso..."
                className="w-full rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface px-3.5 py-2 text-xs text-ink-primary placeholder-ink-muted outline-none transition-colors"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-xs font-medium text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!parsed.amount}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-action-primary hover:bg-action-primary-hover disabled:opacity-35 disabled:cursor-not-allowed text-white font-medium text-xs transition-colors cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
                Confirmar lançamento
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleFormSubmit} className="p-5 space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {(['expense', 'income'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setType(t);
                    const firstCat = state.categories.find((c) => c.type === t);
                    if (firstCat) setCategoryId(firstCat.id);
                    if (t === 'income' && isCardSource && state.accounts[0]) {
                      setPaymentSource(state.accounts[0].id);
                    }
                  }}
                  className={`py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    type === t
                      ? t === 'income'
                        ? 'bg-positive-bg border-positive/30 text-positive'
                        : 'bg-negative-bg border-negative/30 text-negative'
                      : 'bg-canvas border-hairline text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  {t === 'income' ? 'Receita' : 'Despesa'}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs text-ink-secondary mb-1">Descrição</label>
                <input
                  required
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ex: Supermercado, Aluguel, Salário..."
                  className="w-full rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface px-3.5 py-2 text-sm text-ink-primary outline-none transition-colors"
                />
              </div>

              <div>
                <label className="block text-xs text-ink-secondary mb-1">Valor (R$)</label>
                <input
                  required
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0,00"
                  className="w-full rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface px-3.5 py-2 text-sm text-ink-primary tabular-nums outline-none transition-colors"
                />
              </div>

              <div>
                <label className="block text-xs text-ink-secondary mb-1">Data</label>
                <input
                  required
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface px-3.5 py-2 text-sm text-ink-primary outline-none transition-colors"
                />
              </div>

              <div>
                <label className="block text-xs text-ink-secondary mb-1">Categoria</label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface px-3 py-2 text-sm text-ink-primary outline-none transition-colors"
                >
                  {state.categories
                    .filter((c) => c.type === type)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-ink-secondary mb-1">Conta ou Cartão</label>
                <select
                  value={paymentSource}
                  onChange={(e) => setPaymentSource(e.target.value)}
                  className="w-full rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface px-3 py-2 text-sm text-ink-primary outline-none transition-colors"
                >
                  <optgroup label="Contas Bancárias">
                    {state.accounts
                      .filter((a) => a.type !== 'benefit')
                      .map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({a.institution})
                        </option>
                      ))}
                  </optgroup>
                  {state.accounts.some((a) => a.type === 'benefit') && (
                    <optgroup label="Cartões Alimentação / Benefícios">
                      {state.accounts
                        .filter((a) => a.type === 'benefit')
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} ({a.institution})
                          </option>
                        ))}
                    </optgroup>
                  )}
                  {type === 'expense' && state.creditCards.length > 0 && (
                    <optgroup label="Cartões de Crédito">
                      {state.creditCards.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              {(!isEditing || !editingTransaction?.installmentGroupId) &&
                isCardSource &&
                type === 'expense' && (
                  <div>
                    <label className="block text-xs text-ink-secondary mb-1">Parcelas</label>
                    <select
                      value={installments}
                      onChange={(e) => setInstallments(Number(e.target.value))}
                      className="w-full rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface px-3 py-2 text-sm text-ink-primary outline-none transition-colors"
                    >
                      {[1, 2, 3, 4, 5, 6, 8, 10, 12, 18, 24].map((n) => (
                        <option key={n} value={n}>
                          {n === 1 ? 'À vista (1x)' : `${n}x`}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

              <div>
                <label className="block text-xs text-ink-secondary mb-1">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'cleared' | 'pending')}
                  className="w-full rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface px-3 py-2 text-sm text-ink-primary outline-none transition-colors"
                >
                  <option value="cleared">Efetivado</option>
                  <option value="pending">Pendente / Agendado</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="tx-notes" className="block text-xs text-ink-secondary">
                    Observação <span className="text-ink-muted">(opcional)</span>
                  </label>
                  {notes.length > 0 && (
                    <span className="text-[11px] text-ink-muted tabular-nums">
                      {notes.length}/500
                    </span>
                  )}
                </div>
                <textarea
                  id="tx-notes"
                  rows={2}
                  maxLength={500}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Detalhes adicionais sobre este lançamento..."
                  className="w-full rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface px-3.5 py-2 text-sm text-ink-primary placeholder-ink-muted outline-none transition-colors resize-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-xs font-medium text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-action-primary hover:bg-action-primary-hover text-white font-medium text-xs transition-colors cursor-pointer"
              >
                {isEditing ? 'Salvar alterações' : 'Salvar lançamento'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
