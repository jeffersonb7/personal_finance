import React, { useMemo, useState } from 'react';
import { X, CreditCard as CardIcon, Landmark, Check } from 'lucide-react';
import { useFinance } from '../../store/FinanceContext';
import { parseQuickEntry } from '../../engine/quickParser';
import { formatBRL, toISODate } from '../../engine/formatters';
import { TransactionType } from '../../types/finance';

interface QuickAddModalProps {
  open: boolean;
  onClose: () => void;
}

export const QuickAddModal: React.FC<QuickAddModalProps> = ({ open, onClose }) => {
  const { state, addTransaction } = useFinance();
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

  const parsed = useMemo(
    () => parseQuickEntry(smartText, state.categories, state.accounts, state.creditCards),
    [smartText, state.categories, state.accounts, state.creditCards]
  );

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
    });
    setSmartText('');
    onClose();
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numVal = parseFloat(amount.replace(',', '.'));
    if (!description.trim() || Number.isNaN(numVal) || numVal <= 0) return;

    addTransaction({
      description: description.trim(),
      amount: numVal,
      type,
      date,
      categoryId,
      accountId: isCardSource ? undefined : paymentSource,
      creditCardId: isCardSource ? paymentSource : undefined,
      installments: isCardSource ? installments : 1,
      status,
    });
    setDescription('');
    setAmount('');
    setInstallments(1);
    onClose();
  };

  const parsedCategory = state.categories.find((c) => c.id === parsed.categoryId);
  const parsedAccount = state.accounts.find((a) => a.id === parsed.accountId);
  const parsedCard = state.creditCards.find((c) => c.id === parsed.creditCardId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-[#18181B]/30 backdrop-blur-xs" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg rounded-2xl bg-white border border-[#EAEAE6] shadow-xl shadow-black/8 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#EFEFEA]">
          <div className="flex items-center gap-1 bg-[#F2F2EE] p-1 rounded-lg">
            <button
              type="button"
              onClick={() => setMode('smart')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                mode === 'smart'
                  ? 'bg-white text-[#18181B] shadow-xs'
                  : 'text-[#63636B] hover:text-[#18181B]'
              }`}
            >
              Entrada rápida
            </button>
            <button
              type="button"
              onClick={() => setMode('form')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                mode === 'form'
                  ? 'bg-white text-[#18181B] shadow-xs'
                  : 'text-[#63636B] hover:text-[#18181B]'
              }`}
            >
              Formulário detalhado
            </button>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#63636B] hover:text-[#18181B] hover:bg-[#F2F2EE] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {mode === 'smart' ? (
          <form onSubmit={handleSmartSubmit} className="p-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#63636B] mb-2">
                Escreva livremente — valor, categoria, conta e parcelas são identificados na hora:
              </label>
              <input
                autoFocus
                type="text"
                value={smartText}
                onChange={(e) => setSmartText(e.target.value)}
                placeholder='Ex: "Notebook 3600 12x cartão" ou "Mercado 185,50 nubank"'
                className="w-full rounded-xl bg-[#F8F8F6] border border-[#E5E5E0] focus:border-[#2B5F8A] focus:bg-white px-4 py-3 text-sm text-[#18181B] placeholder-[#94949C] outline-none transition-colors"
              />
              <div className="flex flex-wrap gap-1.5 mt-2.5">
                {[
                  'Mercado 240,50 nubank',
                  'Tênis 600 6x cartão',
                  'Freela site +1800 itau',
                  'Uber 32,90',
                ].map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => setSmartText(example)}
                    className="text-[11px] px-2.5 py-1 rounded-full bg-[#F2F2EE] hover:bg-[#E7E7E2] text-[#63636B] transition-colors cursor-pointer"
                  >
                    {example}
                  </button>
                ))}
              </div>
            </div>

            {smartText.trim().length > 0 && (
              <div className="rounded-xl bg-[#F8F8F6] border border-[#EAEAE6] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-[#63636B]">Resumo identificado</span>
                  <span
                    className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                      parsed.type === 'income'
                        ? 'bg-[#EDF6F2] text-[#1F6E52]'
                        : 'bg-[#FDF2F1] text-[#B4433B]'
                    }`}
                  >
                    {parsed.type === 'income' ? 'Receita' : 'Despesa'}
                  </span>
                </div>
                <div className="flex items-baseline justify-between">
                  <p className="text-sm font-semibold text-[#18181B]">{parsed.description}</p>
                  <p
                    className={`text-base font-semibold tabular-nums ${
                      parsed.type === 'income' ? 'text-[#1F6E52]' : 'text-[#18181B]'
                    }`}
                  >
                    {parsed.amount ? formatBRL(parsed.amount) : '—'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#63636B] pt-1">
                  {parsedCategory && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-[#EAEAE6]">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: parsedCategory.color }}
                      />
                      {parsedCategory.name}
                    </span>
                  )}
                  {parsedCard ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#EEF4F9] text-[#2B5F8A]">
                      <CardIcon className="h-3.5 w-3.5" />
                      {parsedCard.name}
                      {parsed.installments > 1 &&
                        ` (${parsed.installments}x de ${formatBRL((parsed.amount || 0) / parsed.installments)})`}
                    </span>
                  ) : (
                    parsedAccount && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-[#EAEAE6]">
                        <Landmark className="h-3.5 w-3.5 text-[#94949C]" />
                        {parsedAccount.name}
                      </span>
                    )
                  )}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-xs font-medium text-[#63636B] hover:text-[#18181B] hover:bg-[#F2F2EE] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!parsed.amount}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1F2937] hover:bg-[#111827] disabled:opacity-35 disabled:cursor-not-allowed text-white font-medium text-xs transition-colors cursor-pointer"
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
                  }}
                  className={`py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    type === t
                      ? t === 'income'
                        ? 'bg-[#EDF6F2] border-[#1F6E52]/30 text-[#1F6E52]'
                        : 'bg-[#FDF2F1] border-[#B4433B]/30 text-[#B4433B]'
                      : 'bg-[#F8F8F6] border-[#EAEAE6] text-[#63636B]'
                  }`}
                >
                  {t === 'income' ? 'Receita' : 'Despesa'}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs text-[#63636B] mb-1">Descrição</label>
                <input
                  required
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ex: Supermercado, Aluguel, Salário..."
                  className="w-full rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] focus:border-[#2B5F8A] focus:bg-white px-3.5 py-2 text-sm text-[#18181B] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs text-[#63636B] mb-1">Valor (R$)</label>
                <input
                  required
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0,00"
                  className="w-full rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] focus:border-[#2B5F8A] focus:bg-white px-3.5 py-2 text-sm text-[#18181B] tabular-nums outline-none"
                />
              </div>

              <div>
                <label className="block text-xs text-[#63636B] mb-1">Data</label>
                <input
                  required
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] focus:border-[#2B5F8A] focus:bg-white px-3.5 py-2 text-sm text-[#18181B] outline-none"
                />
              </div>

              <div>
                <label className="block text-xs text-[#63636B] mb-1">Categoria</label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] px-3 py-2 text-sm text-[#18181B] outline-none"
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
                <label className="block text-xs text-[#63636B] mb-1">Conta ou Cartão</label>
                <select
                  value={paymentSource}
                  onChange={(e) => setPaymentSource(e.target.value)}
                  className="w-full rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] px-3 py-2 text-sm text-[#18181B] outline-none"
                >
                  <optgroup label="Contas Bancárias">
                    {state.accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.institution})
                      </option>
                    ))}
                  </optgroup>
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

              {isCardSource && type === 'expense' && (
                <div>
                  <label className="block text-xs text-[#63636B] mb-1">Parcelas</label>
                  <select
                    value={installments}
                    onChange={(e) => setInstallments(Number(e.target.value))}
                    className="w-full rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] px-3 py-2 text-sm text-[#18181B] outline-none"
                  >
                    {[1, 2, 3, 4, 5, 6, 8, 10, 12, 18, 24].map((n) => (
                      <option key={n} value={n}>
                        {n === 1 ? 'À vista (1x)' : `${n}x sem juros`}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs text-[#63636B] mb-1">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'cleared' | 'pending')}
                  className="w-full rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] px-3 py-2 text-sm text-[#18181B] outline-none"
                >
                  <option value="cleared">Efetivado</option>
                  <option value="pending">Pendente / Agendado</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-xs font-medium text-[#63636B] hover:text-[#18181B] hover:bg-[#F2F2EE] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#1F2937] hover:bg-[#111827] text-white font-medium text-xs transition-colors cursor-pointer"
              >
                Salvar lançamento
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
