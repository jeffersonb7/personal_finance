import React, { useMemo, useState } from 'react';
import { Check, CreditCard as CardIcon, Landmark, Plus, Trash2, TrendingUp, Wallet, X } from 'lucide-react';
import { useFinance } from '../../store/FinanceContext';
import { getCardBillForMonth, getCardUsedLimit } from '../../engine/projections';
import { addMonthsToKey, formatBRL, formatMonthLabel, getMonthKey } from '../../engine/formatters';
import { AccountType } from '../../types/finance';
import { Money } from '../ui/Money';

const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  checking: 'Conta corrente',
  savings: 'Reserva / Poupança',
  investment: 'Investimentos',
  cash: 'Dinheiro',
  debt: 'Passivo / Financiamento',
};

export const AccountsCardsView: React.FC = () => {
  const {
    state,
    addAccount,
    updateAccountBalance,
    deleteAccount,
    addCreditCard,
    deleteCreditCard,
  } = useFinance();

  const [showAccForm, setShowAccForm] = useState(false);
  const [editingAccId, setEditingAccId] = useState<string | null>(null);
  const [editingAccBal, setEditingAccBal] = useState('');
  const [accName, setAccName] = useState('');
  const [accInst, setAccInst] = useState('');
  const [accType, setAccType] = useState<AccountType>('checking');
  const [accBalance, setAccBalance] = useState('');

  const [showCardForm, setShowCardForm] = useState(false);
  const [cardName, setCardName] = useState('');
  const [cardInst, setCardInst] = useState('');
  const [cardLimit, setCardLimit] = useState('');
  const [cardClosing, setCardClosing] = useState('24');
  const [cardDue, setCardDue] = useState('1');

  const currentMonth = getMonthKey(new Date());
  const nextFourMonths = useMemo(
    () => [0, 1, 2, 3].map((offset) => addMonthsToKey(currentMonth, offset)),
    [currentMonth]
  );

  const handleAddAccount = (e: React.FormEvent) => {
    e.preventDefault();
    const bal = parseFloat(accBalance.replace(',', '.')) || 0;
    if (!accName.trim()) return;
    addAccount({
      name: accName.trim(),
      institution: accInst.trim() || 'Banco',
      type: accType,
      balance: bal,
      color: '#475569',
      includeInLiquidity: accType === 'checking' || accType === 'cash',
    });
    setAccName('');
    setAccInst('');
    setAccBalance('');
    setShowAccForm(false);
  };

  const handleAddCard = (e: React.FormEvent) => {
    e.preventDefault();
    const lim = parseFloat(cardLimit.replace(',', '.')) || 5000;
    if (!cardName.trim()) return;
    addCreditCard({
      name: cardName.trim(),
      institution: cardInst.trim() || 'Banco',
      brand: 'Mastercard',
      limit: lim,
      closingDay: Math.min(28, Math.max(1, parseInt(cardClosing, 10) || 20)),
      dueDay: Math.min(28, Math.max(1, parseInt(cardDue, 10) || 1)),
      color: '#2B5F8A',
      defaultAccountId: state.accounts[0]?.id || 'acc_itau',
    });
    setCardName('');
    setCardInst('');
    setCardLimit('');
    setShowCardForm(false);
  };

  return (
    <div className="space-y-9">
      {/* Accounts */}
      <section className="space-y-4">
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[#18181B]">
              Contas e patrimônio
            </h1>
            <p className="text-xs text-[#63636B] mt-1">
              Saldos de liquidez, reservas, investimentos e passivos
            </p>
          </div>
          <button
            onClick={() => setShowAccForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-[#E5E5E0] hover:bg-[#F2F2EE] text-xs font-medium text-[#18181B] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Nova conta
          </button>
        </div>

        {showAccForm && (
          <form
            onSubmit={handleAddAccount}
            className="grid grid-cols-1 sm:grid-cols-5 gap-3 p-4 rounded-2xl bg-white border border-[#E5E5E0]"
          >
            <input
              required
              placeholder="Nome da conta"
              value={accName}
              onChange={(e) => setAccName(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] text-xs text-[#18181B] outline-none"
            />
            <input
              placeholder="Instituição (ex: Nubank)"
              value={accInst}
              onChange={(e) => setAccInst(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] text-xs text-[#18181B] outline-none"
            />
            <select
              value={accType}
              onChange={(e) => setAccType(e.target.value as AccountType)}
              className="px-3 py-2 rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] text-xs text-[#18181B] outline-none"
            >
              {Object.entries(ACCOUNT_TYPE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
            <input
              required
              type="number"
              step="0.01"
              placeholder="Saldo atual (R$)"
              value={accBalance}
              onChange={(e) => setAccBalance(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] text-xs text-[#18181B] tabular-nums outline-none"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#1F2937] hover:bg-[#111827] text-white text-xs font-medium cursor-pointer"
            >
              Adicionar
            </button>
          </form>
        )}

        <div className="rounded-2xl bg-white border border-[#EAEAE6] divide-y divide-[#F2F2EE]">
          {state.accounts.map((acc) => {
            const isDebt = acc.type === 'debt';
            return (
              <div
                key={acc.id}
                className="group px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAF9F6] transition-colors"
              >
                <div className="flex items-center gap-3.5">
                  <div className="h-9 w-9 rounded-lg bg-[#F2F2EE] text-[#3F3F46] flex items-center justify-center shrink-0">
                    {acc.type === 'investment' ? (
                      <TrendingUp className="h-4 w-4" />
                    ) : acc.type === 'cash' ? (
                      <Wallet className="h-4 w-4" />
                    ) : (
                      <Landmark className="h-4 w-4" />
                    )}
                  </div>
                  <div>
                    <p className="text-sm font-medium text-[#18181B]">{acc.name}</p>
                    <p className="text-xs text-[#94949C]">
                      {acc.institution} · {ACCOUNT_TYPE_LABELS[acc.type]}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4">
                  {editingAccId === acc.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const parsed = parseFloat(editingAccBal.replace(',', '.'));
                        if (!Number.isNaN(parsed)) updateAccountBalance(acc.id, parsed);
                        setEditingAccId(null);
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <div className="relative">
                        <span className="text-[11px] text-[#94949C] absolute left-2.5 top-1/2 -translate-y-1/2">
                          R$
                        </span>
                        <input
                          autoFocus
                          type="number"
                          step="0.01"
                          value={editingAccBal}
                          onChange={(e) => setEditingAccBal(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') setEditingAccId(null);
                          }}
                          className="w-32 pl-8 pr-2.5 py-1.5 rounded-lg bg-[#F8F8F6] border border-[#2B5F8A] text-xs text-[#18181B] tabular-nums outline-none"
                        />
                      </div>
                      <button
                        type="submit"
                        title="Salvar saldo"
                        className="p-1.5 rounded-lg bg-[#1F2937] hover:bg-[#111827] text-white cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingAccId(null)}
                        title="Cancelar"
                        className="p-1.5 rounded-lg text-[#63636B] hover:bg-[#EFEFEA] cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </form>
                  ) : (
                    <>
                      <Money
                        value={isDebt ? -Math.abs(acc.balance) : acc.balance}
                        size="lg"
                        className={isDebt ? 'text-[#B4433B]' : 'text-[#18181B]'}
                      />
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => {
                            setEditingAccId(acc.id);
                            setEditingAccBal(String(acc.balance));
                          }}
                          className="text-xs px-2.5 py-1 rounded-md text-[#63636B] hover:text-[#18181B] hover:bg-[#EFEFEA] cursor-pointer"
                        >
                          Ajustar
                        </button>
                        <button
                          onClick={() => deleteAccount(acc.id)}
                          className="p-1.5 rounded-md text-[#94949C] opacity-40 group-hover:opacity-100 hover:text-[#B4433B] hover:bg-[#FDF2F1] cursor-pointer"
                          title="Remover conta"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Credit Cards */}
      <section className="space-y-4">
        <div className="flex items-end justify-between">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-[#18181B]">
              Cartões de crédito e faturas futuras
            </h2>
            <p className="text-xs text-[#63636B] mt-1">
              Limite comprometido, fechamento, vencimento e projeção de parcelas
            </p>
          </div>
          <button
            onClick={() => setShowCardForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-[#E5E5E0] hover:bg-[#F2F2EE] text-xs font-medium text-[#18181B] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Novo cartão
          </button>
        </div>

        {showCardForm && (
          <form
            onSubmit={handleAddCard}
            className="grid grid-cols-1 sm:grid-cols-6 gap-3 p-4 rounded-2xl bg-white border border-[#E5E5E0]"
          >
            <input
              required
              placeholder="Nome do cartão"
              value={cardName}
              onChange={(e) => setCardName(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] text-xs text-[#18181B] outline-none"
            />
            <input
              placeholder="Emissor"
              value={cardInst}
              onChange={(e) => setCardInst(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] text-xs text-[#18181B] outline-none"
            />
            <input
              required
              type="number"
              placeholder="Limite (R$)"
              value={cardLimit}
              onChange={(e) => setCardLimit(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] text-xs text-[#18181B] outline-none"
            />
            <input
              type="number"
              min="1"
              max="28"
              placeholder="Dia fechamento"
              value={cardClosing}
              onChange={(e) => setCardClosing(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] text-xs text-[#18181B] outline-none"
            />
            <input
              type="number"
              min="1"
              max="28"
              placeholder="Dia vencimento"
              value={cardDue}
              onChange={(e) => setCardDue(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[#F8F8F6] border border-[#E5E5E0] text-xs text-[#18181B] outline-none"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#1F2937] hover:bg-[#111827] text-white text-xs font-medium cursor-pointer"
            >
              Salvar cartão
            </button>
          </form>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {state.creditCards.map((card) => {
            const usedLimit = getCardUsedLimit(state.transactions, card.id, currentMonth);
            const availableLimit = Math.max(0, card.limit - usedLimit);
            const usedPct = Math.min(100, (usedLimit / card.limit) * 100);
            const currentBill = getCardBillForMonth(state.transactions, card.id, currentMonth);

            return (
              <div
                key={card.id}
                className="rounded-2xl bg-white border border-[#EAEAE6] p-6 space-y-5"
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-[#F2F2EE] text-[#18181B] flex items-center justify-center">
                      <CardIcon className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-[#18181B]">{card.name}</h3>
                      <p className="text-xs text-[#94949C] mt-0.5">
                        {card.brand} · Fecha dia {card.closingDay} · Vence dia {card.dueDay}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => deleteCreditCard(card.id)}
                    className="p-1.5 rounded-lg text-[#94949C] hover:text-[#B4433B] hover:bg-[#FDF2F1] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Soft Limit Bar */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#63636B]">
                      Comprometido:{' '}
                      <strong className="text-[#18181B] tabular-nums">{formatBRL(usedLimit)}</strong>
                    </span>
                    <span className="text-[#1F6E52] font-medium tabular-nums">
                      Disponível: {formatBRL(availableLimit)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#EFEFEA] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        usedPct > 80
                          ? 'bg-[#B4433B]'
                          : usedPct > 55
                            ? 'bg-[#C49A52]'
                            : 'bg-[#2B5F8A]'
                      }`}
                      style={{ width: `${usedPct}%` }}
                    />
                  </div>
                </div>

                {/* Future Bills Strip */}
                <div>
                  <p className="text-[11px] font-medium text-[#94949C] mb-2">
                    Projeção de faturas (próximos 4 meses)
                  </p>
                  <div className="grid grid-cols-4 gap-2">
                    {nextFourMonths.map((m, idx) => {
                      const bill = getCardBillForMonth(state.transactions, card.id, m);
                      return (
                        <div
                          key={m}
                          className={`p-2.5 rounded-xl border text-center ${
                            idx === 0
                              ? 'bg-[#EEF4F9] border-[#D3E2EE]'
                              : 'bg-[#F8F8F6] border-[#EFEFEA]'
                          }`}
                        >
                          <span className="block text-[10px] text-[#63636B]">
                            {idx === 0 ? 'Atual' : formatMonthLabel(m)}
                          </span>
                          <span className="block text-xs font-semibold text-[#18181B] tabular-nums mt-0.5">
                            {formatBRL(bill, true)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="text-[11px] text-[#94949C] flex justify-between pt-2 border-t border-[#F2F2EE]">
                  <span>Fatura atual: {formatBRL(currentBill)}</span>
                  <span>Limite total: {formatBRL(card.limit)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
