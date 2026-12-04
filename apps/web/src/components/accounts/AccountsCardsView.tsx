import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CreditCard as CardIcon,
  Landmark,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  Trash2,
  TrendingUp,
  Utensils,
  Wallet,
  X,
} from 'lucide-react';
import { useFinance } from '../../store/FinanceContext';
import {
  getCardBillForMonth,
  getCardBillLifecycle,
  getCardBillMonths,
  getCardBillPaidForMonth,
  getCardBillRemainingForMonth,
  getCardUsedLimit,
} from '../../engine/projections';
import {
  formatBRL,
  formatDateBR,
  formatMonthLabel,
  formatShortDateBR,
  getMonthKey,
  toISODate,
} from '../../engine/formatters';
import { Account, AccountType, CardBillStatus, CreditCard } from '../../types/finance';
import { InfoTooltip } from '../ui/InfoTooltip';
import { Money } from '../ui/Money';
import { CardBillsCarousel } from './CardBillsCarousel';
import { CardBillDetailModal } from './CardBillDetailModal';
import { getCardPaidBillDivergences } from '../../engine/billReconciliation';
import { CARD_TIMELINE_PALETTE } from '../../engine/cardTimeline';

const CDI_ANNUAL_REF = 14.15;

const CDI_PRESETS = [
  { label: '100% CDI', pct: 100 },
  { label: '105% CDI', pct: 105 },
  { label: '110% CDI', pct: 110 },
  { label: '120% CDI', pct: 120 },
];

function cdiToAnnualRate(cdiPct: number): number {
  return Math.round(CDI_ANNUAL_REF * (cdiPct / 100) * 100) / 100;
}

function estimateMonthlyYield(balance: number, annualYieldRate?: number): number {
  if (!annualYieldRate || annualYieldRate <= 0 || balance <= 0) return 0;
  const monthlyRate = Math.pow(1 + annualYieldRate / 100, 1 / 12) - 1;
  return balance * monthlyRate;
}

const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  checking: 'Conta corrente',
  benefit: 'Cartão alimentação / Benefício (VA/VR)',
  savings: 'Reserva / Poupança',
  investment: 'Investimentos',
  cash: 'Dinheiro',
  debt: 'Passivo / Financiamento',
};

const CARD_BRANDS: CreditCard['brand'][] = ['Mastercard', 'Visa', 'Elo', 'Amex'];

const BILL_STATUS_META: Record<
  CardBillStatus,
  { label: string; pillClass: string; chipClass: string }
> = {
  paid: {
    label: 'Paga',
    pillClass: 'bg-positive-bg text-positive',
    chipClass: 'bg-positive-bg border-positive/30',
  },
  overdue: {
    label: 'Vencida',
    pillClass: 'bg-negative-bg text-negative',
    chipClass: 'bg-negative-bg/60 border-negative/30',
  },
  closed: {
    label: 'Fechada',
    pillClass: 'bg-warning-bg text-warning',
    chipClass: 'bg-warning-bg/70 border-warning-border',
  },
  partial: {
    label: 'Parcial',
    pillClass: 'bg-warning-bg text-warning',
    chipClass: 'bg-warning-bg/70 border-warning-border',
  },
  open: {
    label: 'Aberta',
    pillClass: 'bg-projection-bg text-projection',
    chipClass: 'bg-projection-bg border-projection-border',
  },
  future: {
    label: 'Futura',
    pillClass: 'bg-surface-subtle text-ink-muted',
    chipClass: 'bg-canvas border-hairline hover:border-ink-muted/40',
  },
};

export const AccountsCardsView: React.FC = () => {
  const {
    state,
    addAccount,
    updateAccountBalance,
    updateAccount,
    deleteAccount,
    addCreditCard,
    updateCreditCard,
    deleteCreditCard,
    payCreditCardBill,
    deleteCardBillPayment,
    promptBillAdjustment,
  } = useFinance();

  const [showAccForm, setShowAccForm] = useState(false);
  const [editingAccId, setEditingAccId] = useState<string | null>(null);
  const [editingAccBal, setEditingAccBal] = useState('');
  const [detailAccId, setDetailAccId] = useState<string | null>(null);
  const [detailAccName, setDetailAccName] = useState('');
  const [detailAccInst, setDetailAccInst] = useState('');
  const [detailAccType, setDetailAccType] = useState<AccountType>('checking');
  const [detailAccBal, setDetailAccBal] = useState('');
  const [detailAccYield, setDetailAccYield] = useState('');
  const [detailAccLiquidity, setDetailAccLiquidity] = useState(true);

  const [accName, setAccName] = useState('');
  const [accInst, setAccInst] = useState('');
  const [accType, setAccType] = useState<AccountType>('checking');
  const [accBalance, setAccBalance] = useState('');
  const [accYield, setAccYield] = useState('');

  const [showCardForm, setShowCardForm] = useState(false);
  const [cardName, setCardName] = useState('');
  const [cardInst, setCardInst] = useState('');
  const [cardLimit, setCardLimit] = useState('');
  const [cardClosing, setCardClosing] = useState('24');
  const [cardDue, setCardDue] = useState('1');

  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [editCardName, setEditCardName] = useState('');
  const [editCardInst, setEditCardInst] = useState('');
  const [editCardBrand, setEditCardBrand] = useState<CreditCard['brand']>('Mastercard');
  const [editCardLimit, setEditCardLimit] = useState('');
  const [editCardClosing, setEditCardClosing] = useState('24');
  const [editCardDue, setEditCardDue] = useState('1');
  const [editCardDefaultAcc, setEditCardDefaultAcc] = useState('');

  const [payingCardId, setPayingCardId] = useState<string | null>(null);
  const [payBillingMonth, setPayBillingMonth] = useState('');
  const [payAccountId, setPayAccountId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(() => toISODate(new Date()));
  const [payNotes, setPayNotes] = useState('');
  const [paySubmitting, setPaySubmitting] = useState(false);
  const [detailBillTarget, setDetailBillTarget] = useState<{
    cardId: string;
    billingMonth: string;
  } | null>(null);

  const payableAccounts = useMemo(
    () => state.accounts.filter((a) => a.type !== 'debt' && a.type !== 'benefit'),
    [state.accounts]
  );

  const openPayBillForm = (
    card: CreditCard,
    preferredMonth: string,
    options?: { allowAnyMonth?: boolean }
  ) => {
    const preferredRemaining = getCardBillRemainingForMonth(
      state.transactions,
      state.cardBillPayments,
      card.id,
      preferredMonth
    );

    const cardMonths = getCardBillMonths(
      state.transactions,
      state.cardBillPayments,
      card.id,
      currentMonth
    );
    const targetMonth =
      options?.allowAnyMonth || preferredRemaining > 0
        ? preferredMonth
        : cardMonths.find(
            (m) =>
              getCardBillRemainingForMonth(state.transactions, state.cardBillPayments, card.id, m) >
              0
          );

    if (!targetMonth) return;

    const remaining = getCardBillRemainingForMonth(
      state.transactions,
      state.cardBillPayments,
      card.id,
      targetMonth
    );
    const defaultAcc =
      payableAccounts.find((a) => a.id === card.defaultAccountId)?.id ||
      payableAccounts[0]?.id ||
      '';

    setEditingCardId(null);
    setPayingCardId(card.id);
    setPayBillingMonth(targetMonth);
    setPayAccountId(defaultAcc);
    setPayAmount(remaining > 0 ? remaining.toFixed(2) : '');
    setPayDate(toISODate(new Date()));
    setPayNotes('');
  };

  const openAccountDetails = (acc: Account) => {
    setEditingAccId(null);
    setDetailAccId(acc.id);
    setDetailAccName(acc.name);
    setDetailAccInst(acc.institution);
    setDetailAccType(acc.type);
    setDetailAccBal(String(acc.balance));
    setDetailAccYield(acc.annualYieldRate ? String(acc.annualYieldRate) : '');
    setDetailAccLiquidity(acc.includeInLiquidity);
  };

  const openCardEdit = (card: CreditCard) => {
    setEditingCardId(card.id);
    setEditCardName(card.name);
    setEditCardInst(card.institution);
    setEditCardBrand(card.brand);
    setEditCardLimit(String(card.limit));
    setEditCardClosing(String(card.closingDay));
    setEditCardDue(String(card.dueDay));
    setEditCardDefaultAcc(card.defaultAccountId || '');
  };

  const currentMonth = getMonthKey(new Date());

  const totalEstimatedMonthlyYield = useMemo(() => {
    return state.accounts.reduce(
      (sum, acc) =>
        acc.type === 'debt' || acc.type === 'benefit'
          ? sum
          : sum + estimateMonthlyYield(acc.balance, acc.annualYieldRate),
      0
    );
  }, [state.accounts]);

  const handleAddAccount = (e: React.FormEvent) => {
    e.preventDefault();
    const bal = parseFloat(accBalance.replace(',', '.')) || 0;
    const yieldVal = parseFloat(accYield.replace(',', '.'));
    if (!accName.trim()) return;
    const supportsYield = accType !== 'debt' && accType !== 'benefit';
    addAccount({
      name: accName.trim(),
      institution: accInst.trim() || 'Banco',
      type: accType,
      balance: bal,
      annualYieldRate:
        supportsYield && !Number.isNaN(yieldVal) && yieldVal > 0 ? yieldVal : undefined,
      color: accType === 'benefit' ? '#A37B4E' : '#475569',
      includeInLiquidity: accType === 'checking' || accType === 'cash',
    });
    setAccName('');
    setAccInst('');
    setAccBalance('');
    setAccYield('');
    setShowAccForm(false);
  };

  const handleAddCard = (e: React.FormEvent) => {
    e.preventDefault();
    const lim = parseFloat(cardLimit.replace(',', '.')) || 5000;
    if (!cardName.trim()) return;
    const usedCardColors = new Set(
      state.creditCards.map((c) => c.color?.trim().toUpperCase()).filter(Boolean)
    );
    const nextCardColor =
      CARD_TIMELINE_PALETTE.find((color) => !usedCardColors.has(color.toUpperCase())) ??
      CARD_TIMELINE_PALETTE[state.creditCards.length % CARD_TIMELINE_PALETTE.length];

    addCreditCard({
      name: cardName.trim(),
      institution: cardInst.trim() || 'Banco',
      brand: 'Mastercard',
      limit: lim,
      closingDay: Math.min(31, Math.max(1, parseInt(cardClosing, 10) || 20)),
      dueDay: Math.min(31, Math.max(1, parseInt(cardDue, 10) || 1)),
      color: nextCardColor,
      defaultAccountId: state.accounts[0]?.id || '',
    });
    setCardName('');
    setCardInst('');
    setCardLimit('');
    setShowCardForm(false);
  };

  return (
    <div className="space-y-7">
      {/* Accounts */}
      <section className="space-y-4">
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-ink-primary">
              Contas e patrimônio
            </h1>
            <p className="text-xs text-ink-secondary mt-1 flex flex-wrap items-center gap-1">
              <span>Saldos de liquidez, reservas, investimentos e passivos</span>
              {totalEstimatedMonthlyYield > 0 && (
                <span className="inline-flex items-center gap-1 text-positive font-medium tabular-nums">
                  · Rendimento estimado: +{formatBRL(totalEstimatedMonthlyYield)}/mês
                  <InfoTooltip metricKey="estimatedMonthlyYield" />
                </span>
              )}
            </p>
          </div>
          <button
            onClick={() => setShowAccForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-surface border border-hairline hover:bg-surface-subtle text-xs font-medium text-ink-primary transition-colors cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Nova conta
          </button>
        </div>

        {showAccForm && (
          <form
            onSubmit={handleAddAccount}
            className="space-y-3 p-4 rounded-2xl bg-surface border border-hairline"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
              <div>
                <label htmlFor="acc-name" className="block text-[11px] font-medium text-ink-secondary mb-1">
                  Nome da conta
                </label>
                <input
                  id="acc-name"
                  required
                  placeholder="Ex: Caixinha CDB"
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary placeholder-ink-muted outline-none transition-colors"
                />
              </div>
              <div>
                <label htmlFor="acc-inst" className="block text-[11px] font-medium text-ink-secondary mb-1">
                  Instituição
                </label>
                <input
                  id="acc-inst"
                  placeholder="Ex: Nubank, Itaú"
                  value={accInst}
                  onChange={(e) => setAccInst(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary placeholder-ink-muted outline-none transition-colors"
                />
              </div>
              <div>
                <label htmlFor="acc-type" className="block text-[11px] font-medium text-ink-secondary mb-1">
                  Tipo de conta
                </label>
                <select
                  id="acc-type"
                  value={accType}
                  onChange={(e) => setAccType(e.target.value as AccountType)}
                  className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary outline-none transition-colors"
                >
                  {Object.entries(ACCOUNT_TYPE_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="acc-balance" className="block text-[11px] font-medium text-ink-secondary mb-1">
                  Saldo atual (R$)
                </label>
                <input
                  id="acc-balance"
                  required
                  type="number"
                  step="0.01"
                  placeholder="0,00"
                  value={accBalance}
                  onChange={(e) => setAccBalance(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary placeholder-ink-muted tabular-nums outline-none transition-colors"
                />
              </div>
              <div>
                <label htmlFor="acc-yield" className="block text-[11px] font-medium text-ink-secondary mb-1">
                  Rendimento (% a.a.)
                </label>
                <input
                  id="acc-yield"
                  type="number"
                  step="0.01"
                  min="0"
                  disabled={accType === 'debt' || accType === 'benefit'}
                  placeholder="Ex: 14,15"
                  value={accYield}
                  onChange={(e) => setAccYield(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface disabled:opacity-40 text-xs text-ink-primary placeholder-ink-muted tabular-nums outline-none transition-colors"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-action-primary hover:bg-action-primary-hover text-white text-xs font-medium transition-colors cursor-pointer"
              >
                Adicionar
              </button>
            </div>
            {accType !== 'debt' && accType !== 'benefit' && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] text-ink-muted mr-1">
                  Atalhos CDI (ref. {CDI_ANNUAL_REF.toFixed(2).replace('.', ',')}% a.a.):
                </span>
                {CDI_PRESETS.map((p) => (
                  <button
                    key={p.pct}
                    type="button"
                    onClick={() => setAccYield(String(cdiToAnnualRate(p.pct)))}
                    className="text-[11px] px-2.5 py-0.5 rounded-full bg-surface-subtle hover:bg-hairline text-ink-secondary hover:text-ink-primary transition-colors cursor-pointer"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            )}
          </form>
        )}

        <div className="rounded-2xl bg-surface border border-hairline divide-y divide-hairline">
          {state.accounts.map((acc) => {
            const isDebt = acc.type === 'debt';
            const isBenefit = acc.type === 'benefit';
            const supportsYield = !isDebt && !isBenefit;
            const monthlyYield = supportsYield
              ? estimateMonthlyYield(acc.balance, acc.annualYieldRate)
              : 0;
            const benefitSpentThisMonth = isBenefit
              ? state.transactions
                  .filter(
                    (tx) =>
                      tx.accountId === acc.id &&
                      tx.type === 'expense' &&
                      tx.date.slice(0, 7) === currentMonth
                  )
                  .reduce((sum, tx) => sum + tx.amount, 0)
              : 0;

            return (
              <div key={acc.id} className="group hover:bg-surface-hover transition-colors">
                <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3.5">
                    <div
                      className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 ${
                        isBenefit
                          ? 'bg-warning-bg text-warning'
                          : 'bg-surface-subtle text-ink-secondary'
                      }`}
                    >
                      {acc.type === 'investment' ? (
                        <TrendingUp className="h-4 w-4" />
                      ) : acc.type === 'cash' ? (
                        <Wallet className="h-4 w-4" />
                      ) : isBenefit ? (
                        <Utensils className="h-4 w-4" />
                      ) : (
                        <Landmark className="h-4 w-4" />
                      )}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-ink-primary">{acc.name}</p>
                      <p className="text-xs text-ink-muted">
                        {acc.institution} · {ACCOUNT_TYPE_LABELS[acc.type]}
                        {isBenefit && (
                          <span className="text-ink-secondary font-medium tabular-nums">
                            {' '}
                            · Consumido no mês: {formatBRL(benefitSpentThisMonth)}
                          </span>
                        )}
                        {supportsYield && acc.annualYieldRate && acc.annualYieldRate > 0 && (
                          <span className="text-positive font-medium tabular-nums">
                            {' '}
                            · {acc.annualYieldRate.toFixed(2).replace('.', ',')}% a.a.
                            {monthlyYield > 0 && ` (≈ +${formatBRL(monthlyYield)}/mês)`}
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4">
                    {editingAccId === acc.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const parsedBal = parseFloat(editingAccBal.replace(',', '.'));
                          if (!Number.isNaN(parsedBal)) {
                            updateAccountBalance(acc.id, parsedBal);
                          }
                          setEditingAccId(null);
                        }}
                        className="flex items-center gap-1.5"
                      >
                        <div className="relative">
                          <span className="text-[11px] text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2">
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
                            aria-label="Novo saldo"
                            className="w-32 pl-8 pr-2.5 py-1.5 rounded-lg bg-canvas border border-projection focus:bg-surface text-xs text-ink-primary tabular-nums outline-none transition-colors"
                          />
                        </div>
                        <button
                          type="submit"
                          title="Salvar saldo"
                          className="p-1.5 rounded-lg bg-action-primary hover:bg-action-primary-hover text-white transition-colors cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingAccId(null)}
                          title="Cancelar"
                          className="p-1.5 rounded-lg text-ink-secondary hover:bg-surface-subtle transition-colors cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </form>
                    ) : (
                      <>
                        <Money
                          value={isDebt ? -Math.abs(acc.balance) : acc.balance}
                          size="lg"
                          className={isDebt ? 'text-negative' : 'text-ink-primary'}
                        />
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => {
                              setDetailAccId(null);
                              setEditingAccId(acc.id);
                              setEditingAccBal(String(acc.balance));
                            }}
                            className="text-xs px-2.5 py-1 rounded-md text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer"
                          >
                            Ajustar
                          </button>
                          <button
                            onClick={() =>
                              detailAccId === acc.id
                                ? setDetailAccId(null)
                                : openAccountDetails(acc)
                            }
                            title="Editar detalhes da conta"
                            className="p-1.5 rounded-lg text-ink-muted opacity-40 group-hover:opacity-100 hover:text-ink-primary hover:bg-surface-subtle transition-all cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            onClick={() => deleteAccount(acc.id)}
                            className="p-1.5 rounded-lg text-ink-muted opacity-40 group-hover:opacity-100 hover:text-negative hover:bg-negative-bg transition-all cursor-pointer"
                            title="Remover conta"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {detailAccId === acc.id && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const parsedBal = parseFloat(detailAccBal.replace(',', '.'));
                      const parsedYield = parseFloat(detailAccYield.replace(',', '.'));
                      if (!detailAccName.trim() || Number.isNaN(parsedBal)) return;
                      const allowYield = detailAccType !== 'debt' && detailAccType !== 'benefit';
                      updateAccount(acc.id, {
                        name: detailAccName.trim(),
                        institution: detailAccInst.trim() || 'Banco',
                        type: detailAccType,
                        balance: parsedBal,
                        annualYieldRate:
                          allowYield && !Number.isNaN(parsedYield) && parsedYield > 0
                            ? parsedYield
                            : 0,
                        includeInLiquidity: detailAccType === 'debt' ? false : detailAccLiquidity,
                        color: detailAccType === 'benefit' ? '#A37B4E' : acc.color,
                      });
                      setDetailAccId(null);
                    }}
                    className="px-6 pb-5 pt-3 border-t border-hairline bg-canvas/60 space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                      <div>
                        <label
                          htmlFor={`edit-acc-name-${acc.id}`}
                          className="block text-[11px] font-medium text-ink-secondary mb-1"
                        >
                          Nome da conta
                        </label>
                        <input
                          id={`edit-acc-name-${acc.id}`}
                          required
                          value={detailAccName}
                          onChange={(e) => setDetailAccName(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-surface border border-hairline focus:border-projection text-xs text-ink-primary outline-none transition-colors"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`edit-acc-inst-${acc.id}`}
                          className="block text-[11px] font-medium text-ink-secondary mb-1"
                        >
                          Instituição
                        </label>
                        <input
                          id={`edit-acc-inst-${acc.id}`}
                          value={detailAccInst}
                          onChange={(e) => setDetailAccInst(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-surface border border-hairline focus:border-projection text-xs text-ink-primary outline-none transition-colors"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`edit-acc-type-${acc.id}`}
                          className="block text-[11px] font-medium text-ink-secondary mb-1"
                        >
                          Tipo de conta
                        </label>
                        <select
                          id={`edit-acc-type-${acc.id}`}
                          value={detailAccType}
                          onChange={(e) => {
                            const nextType = e.target.value as AccountType;
                            setDetailAccType(nextType);
                            if (nextType === 'debt' || nextType === 'benefit') {
                              setDetailAccYield('');
                              setDetailAccLiquidity(false);
                            }
                          }}
                          className="w-full px-3 py-2 rounded-lg bg-surface border border-hairline focus:border-projection text-xs text-ink-primary outline-none transition-colors"
                        >
                          {Object.entries(ACCOUNT_TYPE_LABELS).map(([k, label]) => (
                            <option key={k} value={k}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor={`edit-acc-bal-${acc.id}`}
                          className="block text-[11px] font-medium text-ink-secondary mb-1"
                        >
                          Saldo atual (R$)
                        </label>
                        <input
                          id={`edit-acc-bal-${acc.id}`}
                          required
                          type="number"
                          step="0.01"
                          value={detailAccBal}
                          onChange={(e) => setDetailAccBal(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-surface border border-hairline focus:border-projection text-xs text-ink-primary tabular-nums outline-none transition-colors"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`edit-acc-yield-${acc.id}`}
                          className="block text-[11px] font-medium text-ink-secondary mb-1"
                        >
                          Rendimento (% a.a.)
                        </label>
                        <input
                          id={`edit-acc-yield-${acc.id}`}
                          type="number"
                          step="0.01"
                          min="0"
                          disabled={detailAccType === 'debt' || detailAccType === 'benefit'}
                          placeholder="0,00"
                          value={detailAccYield}
                          onChange={(e) => setDetailAccYield(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg bg-surface border border-hairline focus:border-projection disabled:opacity-40 text-xs text-ink-primary tabular-nums outline-none transition-colors"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex flex-wrap items-center gap-3">
                        {detailAccType !== 'debt' && detailAccType !== 'benefit' && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] text-ink-muted">CDI:</span>
                            {CDI_PRESETS.map((p) => (
                              <button
                                key={p.pct}
                                type="button"
                                onClick={() => setDetailAccYield(String(cdiToAnnualRate(p.pct)))}
                                className="text-[11px] px-2 py-0.5 rounded-full bg-surface-subtle hover:bg-hairline text-ink-secondary hover:text-ink-primary transition-colors cursor-pointer"
                              >
                                {p.label}
                              </button>
                            ))}
                          </div>
                        )}
                        {detailAccType !== 'debt' && (
                          <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary cursor-pointer">
                            <input
                              type="checkbox"
                              checked={detailAccLiquidity}
                              onChange={(e) => setDetailAccLiquidity(e.target.checked)}
                              className="rounded border-hairline accent-projection"
                            />
                            Incluir no caixa disponível (liquidez)
                          </label>
                        )}
                      </div>

                      <div className="flex items-center gap-2 ml-auto">
                        <button
                          type="button"
                          onClick={() => setDetailAccId(null)}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          className="px-3.5 py-1.5 rounded-lg bg-action-primary hover:bg-action-primary-hover text-white text-xs font-medium transition-colors cursor-pointer"
                        >
                          Salvar detalhes
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Credit Cards */}
      <section className="space-y-4">
        <div className="flex items-end justify-between">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-ink-primary">
              Cartões de crédito e faturas futuras
            </h2>
            <p className="text-xs text-ink-secondary mt-1">
              Limite comprometido, fechamento, vencimento e projeção de parcelas
            </p>
          </div>
          <button
            onClick={() => setShowCardForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-surface border border-hairline hover:bg-surface-subtle text-xs font-medium text-ink-primary transition-colors cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Novo cartão
          </button>
        </div>

        {showCardForm && (
          <form
            onSubmit={handleAddCard}
            className="grid grid-cols-1 sm:grid-cols-6 gap-3 items-end p-4 rounded-2xl bg-surface border border-hairline"
          >
            <div>
              <label htmlFor="card-name" className="block text-[11px] font-medium text-ink-secondary mb-1">
                Nome do cartão
              </label>
              <input
                id="card-name"
                required
                placeholder="Ex: Ultravioleta"
                value={cardName}
                onChange={(e) => setCardName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary placeholder-ink-muted outline-none transition-colors"
              />
            </div>
            <div>
              <label htmlFor="card-inst" className="block text-[11px] font-medium text-ink-secondary mb-1">
                Emissor
              </label>
              <input
                id="card-inst"
                placeholder="Ex: Nubank, XP"
                value={cardInst}
                onChange={(e) => setCardInst(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary placeholder-ink-muted outline-none transition-colors"
              />
            </div>
            <div>
              <label htmlFor="card-limit" className="block text-[11px] font-medium text-ink-secondary mb-1">
                Limite (R$)
              </label>
              <input
                id="card-limit"
                required
                type="number"
                placeholder="0,00"
                value={cardLimit}
                onChange={(e) => setCardLimit(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary placeholder-ink-muted tabular-nums outline-none transition-colors"
              />
            </div>
            <div>
              <label htmlFor="card-closing" className="block text-[11px] font-medium text-ink-secondary mb-1">
                Dia fechamento
              </label>
              <input
                id="card-closing"
                type="number"
                min="1"
                max="31"
                placeholder="1 a 31"
                value={cardClosing}
                onChange={(e) => setCardClosing(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary placeholder-ink-muted tabular-nums outline-none transition-colors"
              />
            </div>
            <div>
              <label htmlFor="card-due" className="block text-[11px] font-medium text-ink-secondary mb-1">
                Dia vencimento
              </label>
              <input
                id="card-due"
                type="number"
                min="1"
                max="31"
                placeholder="1 a 31"
                value={cardDue}
                onChange={(e) => setCardDue(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline focus:border-projection focus:bg-surface text-xs text-ink-primary placeholder-ink-muted tabular-nums outline-none transition-colors"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-action-primary hover:bg-action-primary-hover text-white text-xs font-medium transition-colors cursor-pointer"
            >
              Salvar cartão
            </button>
          </form>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {state.creditCards.map((card) => {
            const usedLimit = getCardUsedLimit(
              state.transactions,
              card.id,
              currentMonth,
              state.cardBillPayments
            );
            const availableLimit = Math.max(0, card.limit - usedLimit);
            const usedPct = Math.min(100, (usedLimit / card.limit) * 100);
            const currentBill = getCardBillForMonth(state.transactions, card.id, currentMonth);
            const currentBillPaid = getCardBillPaidForMonth(
              state.cardBillPayments,
              card.id,
              currentMonth
            );
            const currentLifecycle = getCardBillLifecycle(
              card,
              currentMonth,
              currentBill,
              currentBillPaid
            );
            const selectedPayMonth = payingCardId === card.id ? payBillingMonth || currentMonth : currentMonth;
            const selectedPayBillTotal = getCardBillForMonth(
              state.transactions,
              card.id,
              selectedPayMonth
            );
            const selectedPayBillPaid = getCardBillPaidForMonth(
              state.cardBillPayments,
              card.id,
              selectedPayMonth
            );
            const selectedPayLifecycle = getCardBillLifecycle(
              card,
              selectedPayMonth,
              selectedPayBillTotal,
              selectedPayBillPaid
            );
            const cardBillMonths = getCardBillMonths(
              state.transactions,
              state.cardBillPayments,
              card.id,
              currentMonth
            );
            const hasPayableBill = cardBillMonths.some(
              (m) =>
                getCardBillRemainingForMonth(
                  state.transactions,
                  state.cardBillPayments,
                  card.id,
                  m
                ) > 0
            );
            const cardPayments = (state.cardBillPayments || [])
              .filter((p) => p.creditCardId === card.id)
              .slice(0, 4);
            const defaultPayAcc = state.accounts.find((a) => a.id === card.defaultAccountId);

            return (
              <div
                key={card.id}
                className="group rounded-2xl bg-surface border border-hairline p-6 space-y-5"
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-surface-subtle text-ink-primary flex items-center justify-center">
                      <CardIcon className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-ink-primary">{card.name}</h3>
                      <p className="text-xs text-ink-muted mt-0.5">
                        {card.institution} · {card.brand} · Fecha dia {card.closingDay} · Vence dia{' '}
                        {card.dueDay}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5">
                    <button
                      onClick={() =>
                        editingCardId === card.id ? setEditingCardId(null) : openCardEdit(card)
                      }
                      title="Editar detalhes do cartão"
                      className="p-1.5 rounded-lg text-ink-muted opacity-40 group-hover:opacity-100 hover:text-ink-primary hover:bg-surface-subtle transition-all cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => deleteCreditCard(card.id)}
                      title="Remover cartão"
                      className="p-1.5 rounded-lg text-ink-muted opacity-40 group-hover:opacity-100 hover:text-negative hover:bg-negative-bg transition-all cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {editingCardId === card.id && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const lim = parseFloat(editCardLimit.replace(',', '.'));
                      if (!editCardName.trim() || Number.isNaN(lim) || lim <= 0) return;
                      updateCreditCard(card.id, {
                        name: editCardName.trim(),
                        institution: editCardInst.trim() || 'Banco',
                        brand: editCardBrand,
                        limit: lim,
                        closingDay: Math.min(31, Math.max(1, parseInt(editCardClosing, 10) || 20)),
                        dueDay: Math.min(31, Math.max(1, parseInt(editCardDue, 10) || 1)),
                        defaultAccountId: editCardDefaultAcc,
                      });
                      setEditingCardId(null);
                    }}
                    className="p-4 rounded-xl bg-canvas border border-hairline space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor={`edit-card-name-${card.id}`}
                          className="block text-[11px] font-medium text-ink-secondary mb-1"
                        >
                          Nome do cartão
                        </label>
                        <input
                          id={`edit-card-name-${card.id}`}
                          required
                          value={editCardName}
                          onChange={(e) => setEditCardName(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg bg-surface border border-hairline focus:border-projection text-xs text-ink-primary outline-none transition-colors"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`edit-card-inst-${card.id}`}
                          className="block text-[11px] font-medium text-ink-secondary mb-1"
                        >
                          Emissor
                        </label>
                        <input
                          id={`edit-card-inst-${card.id}`}
                          value={editCardInst}
                          onChange={(e) => setEditCardInst(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg bg-surface border border-hairline focus:border-projection text-xs text-ink-primary outline-none transition-colors"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`edit-card-brand-${card.id}`}
                          className="block text-[11px] font-medium text-ink-secondary mb-1"
                        >
                          Bandeira
                        </label>
                        <select
                          id={`edit-card-brand-${card.id}`}
                          value={editCardBrand}
                          onChange={(e) => setEditCardBrand(e.target.value as CreditCard['brand'])}
                          className="w-full px-3 py-1.5 rounded-lg bg-surface border border-hairline focus:border-projection text-xs text-ink-primary outline-none transition-colors"
                        >
                          {CARD_BRANDS.map((b) => (
                            <option key={b} value={b}>
                              {b}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor={`edit-card-limit-${card.id}`}
                          className="block text-[11px] font-medium text-ink-secondary mb-1"
                        >
                          Limite (R$)
                        </label>
                        <input
                          id={`edit-card-limit-${card.id}`}
                          required
                          type="number"
                          step="0.01"
                          min="1"
                          value={editCardLimit}
                          onChange={(e) => setEditCardLimit(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg bg-surface border border-hairline focus:border-projection text-xs text-ink-primary tabular-nums outline-none transition-colors"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`edit-card-closing-${card.id}`}
                          className="block text-[11px] font-medium text-ink-secondary mb-1"
                        >
                          Dia fechamento
                        </label>
                        <input
                          id={`edit-card-closing-${card.id}`}
                          type="number"
                          min="1"
                          max="31"
                          value={editCardClosing}
                          onChange={(e) => setEditCardClosing(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg bg-surface border border-hairline focus:border-projection text-xs text-ink-primary tabular-nums outline-none transition-colors"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`edit-card-due-${card.id}`}
                          className="block text-[11px] font-medium text-ink-secondary mb-1"
                        >
                          Dia vencimento
                        </label>
                        <input
                          id={`edit-card-due-${card.id}`}
                          type="number"
                          min="1"
                          max="31"
                          value={editCardDue}
                          onChange={(e) => setEditCardDue(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg bg-surface border border-hairline focus:border-projection text-xs text-ink-primary tabular-nums outline-none transition-colors"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`edit-card-acc-${card.id}`}
                          className="block text-[11px] font-medium text-ink-secondary mb-1"
                        >
                          Conta padrão de pagamento
                        </label>
                        <select
                          id={`edit-card-acc-${card.id}`}
                          value={editCardDefaultAcc}
                          onChange={(e) => setEditCardDefaultAcc(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg bg-surface border border-hairline focus:border-projection text-xs text-ink-primary outline-none transition-colors"
                        >
                          <option value="">Sem conta padrão</option>
                          {state.accounts
                            .filter((a) => a.type !== 'debt' && a.type !== 'benefit')
                            .map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name} ({a.institution})
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>
                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setEditingCardId(null)}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        className="px-3.5 py-1.5 rounded-lg bg-action-primary hover:bg-action-primary-hover text-white text-xs font-medium transition-colors cursor-pointer"
                      >
                        Salvar cartão
                      </button>
                    </div>
                  </form>
                )}

                {/* Soft Limit Bar */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1 text-ink-secondary">
                      Comprometido:{' '}
                      <strong className="text-ink-primary tabular-nums">{formatBRL(usedLimit)}</strong>
                      <InfoTooltip metricKey="cardCommittedLimit" />
                    </span>
                    <span className="text-positive font-medium tabular-nums">
                      Disponível: {formatBRL(availableLimit)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-surface-subtle overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        usedPct > 80
                          ? 'bg-negative'
                          : usedPct > 55
                            ? 'bg-warning'
                            : 'bg-projection'
                      }`}
                      style={{ width: `${usedPct}%` }}
                    />
                  </div>
                </div>

                {/* Future Bills Carousel */}
                <CardBillsCarousel
                  card={card}
                  months={cardBillMonths}
                  transactions={state.transactions}
                  cardBillPayments={state.cardBillPayments}
                  selectedMonth={payingCardId === card.id ? payBillingMonth : null}
                  onSelectMonth={(m) => openPayBillForm(card, m, { allowAnyMonth: true })}
                  billStatusMeta={BILL_STATUS_META}
                  headerAction={
                    payableAccounts.length > 0 && hasPayableBill ? (
                      <button
                        type="button"
                        onClick={() =>
                          payingCardId === card.id
                            ? setPayingCardId(null)
                            : openPayBillForm(card, currentMonth)
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-lg bg-action-primary hover:bg-action-primary-hover text-white transition-colors cursor-pointer"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        Pagar fatura
                      </button>
                    ) : currentLifecycle.status === 'paid' ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full bg-positive-bg text-positive">
                        <Check className="h-3 w-3" />
                        Fatura atual paga
                      </span>
                    ) : null
                  }
                />

                {/* Paid-bill payment divergence alert with quick reconcile */}
                {(() => {
                  const cardDivergences = getCardPaidBillDivergences(state, card.id);
                  if (cardDivergences.length === 0) return null;
                  return (
                    <div className="space-y-2">
                      {cardDivergences.map((div) => {
                        const isExtra = div.delta > 0;
                        return (
                          <div
                            key={`${div.creditCardId}:${div.billingMonth}`}
                            className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl bg-warning-bg/70 border border-warning/30 text-xs"
                          >
                            <div className="flex items-start gap-2 min-w-0">
                              <AlertTriangle className="h-3.5 w-3.5 text-warning shrink-0 mt-0.5" />
                              <div className="min-w-0">
                                <p className="font-medium text-ink-primary">
                                  Divergência no pagamento · {formatMonthLabel(div.billingMonth)}
                                </p>
                                <p className="text-[11px] text-ink-secondary tabular-nums">
                                  Pago {formatBRL(div.paidAmount)} vs. fatura {formatBRL(div.newTotal)} (
                                  {isExtra
                                    ? `falta ${formatBRL(div.delta)}`
                                    : `excedente de ${formatBRL(Math.abs(div.delta))}`}
                                  )
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => promptBillAdjustment(div)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface border border-hairline hover:bg-surface-subtle text-[11px] font-medium text-ink-primary transition-colors cursor-pointer shrink-0"
                            >
                              <RefreshCw className="h-3 w-3" />
                              Reconciliar pagamento
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}

                {/* Inline Selected Bill & Pay Form */}
                {payingCardId === card.id && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const amt = parseFloat(payAmount.replace(',', '.'));
                      if (!payAccountId || !payBillingMonth || Number.isNaN(amt) || amt <= 0) return;
                      setPaySubmitting(true);
                      try {
                        await payCreditCardBill({
                          creditCardId: card.id,
                          accountId: payAccountId,
                          billingMonth: payBillingMonth,
                          amount: amt,
                          paidOn: payDate,
                          notes: payNotes || undefined,
                        });
                        setPayingCardId(null);
                      } finally {
                        setPaySubmitting(false);
                      }
                    }}
                    className="p-4 rounded-xl bg-canvas border border-hairline space-y-3.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-xs font-semibold text-ink-primary">
                            {selectedPayLifecycle.remaining > 0 && payableAccounts.length > 0
                              ? `Pagamento da fatura · ${formatMonthLabel(selectedPayMonth)}`
                              : `Fatura · ${formatMonthLabel(selectedPayMonth)}`}
                          </p>
                          <span
                            className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                              BILL_STATUS_META[selectedPayLifecycle.status].pillClass
                            }`}
                          >
                            {BILL_STATUS_META[selectedPayLifecycle.status].label}
                          </span>
                        </div>
                        <p className="text-[11px] text-ink-muted">
                          Fecha {formatShortDateBR(selectedPayLifecycle.closingDate)} · Vence{' '}
                          {formatShortDateBR(selectedPayLifecycle.dueDate)} · Total{' '}
                          <span className="font-medium text-ink-secondary tabular-nums">
                            {formatBRL(selectedPayLifecycle.total)}
                          </span>
                          {selectedPayLifecycle.paid > 0 && (
                            <>
                              {' '}
                              · Pago{' '}
                              <span className="font-medium text-positive tabular-nums">
                                {formatBRL(selectedPayLifecycle.paid)}
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setDetailBillTarget({
                              cardId: card.id,
                              billingMonth: selectedPayMonth,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface border border-hairline hover:bg-surface-subtle text-[11px] font-medium text-ink-primary transition-colors cursor-pointer"
                        >
                          <Receipt className="h-3.5 w-3.5 text-ink-secondary" />
                          Ver detalhamento da fatura
                        </button>
                        <button
                          type="button"
                          onClick={() => setPayingCardId(null)}
                          title="Fechar"
                          className="p-1 rounded-md text-ink-muted hover:text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor={`pay-month-${card.id}`}
                          className="block text-[11px] font-medium text-ink-secondary mb-1"
                        >
                          Fatura
                        </label>
                        <select
                          id={`pay-month-${card.id}`}
                          value={payBillingMonth}
                          onChange={(e) => {
                            const nextM = e.target.value;
                            setPayBillingMonth(nextM);
                            const rem = getCardBillRemainingForMonth(
                              state.transactions,
                              state.cardBillPayments,
                              card.id,
                              nextM
                            );
                            setPayAmount(rem > 0 ? rem.toFixed(2) : '');
                          }}
                          className="w-full px-3 py-2 rounded-lg bg-surface border border-hairline focus:border-projection text-xs text-ink-primary outline-none transition-colors"
                        >
                          {cardBillMonths.map((m) => {
                            const tot = getCardBillForMonth(state.transactions, card.id, m);
                            const paid = getCardBillPaidForMonth(state.cardBillPayments, card.id, m);
                            const cycle = getCardBillLifecycle(card, m, tot, paid);
                            return (
                              <option key={m} value={m}>
                                {formatMonthLabel(m)} · {BILL_STATUS_META[cycle.status].label} ·{' '}
                                {cycle.remaining > 0
                                  ? formatBRL(cycle.remaining)
                                  : cycle.status === 'paid'
                                    ? 'Quitada'
                                    : formatBRL(0)}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                      {selectedPayLifecycle.remaining > 0 && payableAccounts.length > 0 ? (
                        <>
                          <div>
                            <label
                              htmlFor={`pay-acc-${card.id}`}
                              className="block text-[11px] font-medium text-ink-secondary mb-1"
                            >
                              Conta que vai pagar
                            </label>
                            <select
                              id={`pay-acc-${card.id}`}
                              required
                              value={payAccountId}
                              onChange={(e) => setPayAccountId(e.target.value)}
                              className="w-full px-3 py-2 rounded-lg bg-surface border border-hairline focus:border-projection text-xs text-ink-primary outline-none transition-colors"
                            >
                              {payableAccounts.map((acc) => (
                                <option key={acc.id} value={acc.id}>
                                  {acc.name} ({formatBRL(acc.balance)})
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label
                              htmlFor={`pay-amount-${card.id}`}
                              className="block text-[11px] font-medium text-ink-secondary mb-1"
                            >
                              Valor pago (R$)
                            </label>
                            <input
                              id={`pay-amount-${card.id}`}
                              required
                              type="number"
                              step="0.01"
                              min="0.01"
                              max={
                                selectedPayLifecycle.remaining > 0
                                  ? selectedPayLifecycle.remaining.toFixed(2)
                                  : undefined
                              }
                              placeholder="0,00"
                              value={payAmount}
                              onChange={(e) => setPayAmount(e.target.value)}
                              className="w-full px-3 py-2 rounded-lg bg-surface border border-hairline focus:border-projection text-xs text-ink-primary tabular-nums outline-none transition-colors"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`pay-date-${card.id}`}
                              className="block text-[11px] font-medium text-ink-secondary mb-1"
                            >
                              Data do pagamento
                            </label>
                            <input
                              id={`pay-date-${card.id}`}
                              required
                              type="date"
                              value={payDate}
                              onChange={(e) => setPayDate(e.target.value)}
                              className="w-full px-3 py-2 rounded-lg bg-surface border border-hairline focus:border-projection text-xs text-ink-primary outline-none transition-colors"
                            />
                          </div>
                        </>
                      ) : (
                        <div className="flex items-end">
                          <div className="w-full px-3 py-2 rounded-lg bg-surface border border-hairline text-xs text-ink-secondary">
                            {selectedPayLifecycle.status === 'paid'
                              ? 'Esta fatura já está quitada.'
                              : 'Sem saldo em aberto nesta fatura.'}
                          </div>
                        </div>
                      )}
                    </div>
                    {selectedPayLifecycle.remaining > 0 && payableAccounts.length > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] text-ink-muted">
                          Debita da conta selecionada sem duplicar despesa.
                        </span>
                        <div className="flex items-center gap-2 ml-auto">
                          <button
                            type="button"
                            onClick={() => setPayingCardId(null)}
                            className="px-3 py-1.5 rounded-lg text-xs font-medium text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle transition-colors cursor-pointer"
                          >
                            Cancelar
                          </button>
                          <button
                            type="submit"
                            disabled={paySubmitting || selectedPayLifecycle.remaining <= 0}
                            className="px-3.5 py-1.5 rounded-lg bg-action-primary hover:bg-action-primary-hover disabled:opacity-50 text-white text-xs font-medium transition-colors cursor-pointer"
                          >
                            {paySubmitting ? 'Salvando...' : 'Confirmar pagamento'}
                          </button>
                        </div>
                      </div>
                    )}
                  </form>
                )}

                {/* Recent Bill Payments for this card */}
                {cardPayments.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-hairline">
                    <p className="text-[11px] font-medium text-ink-muted">Pagamentos registrados</p>
                    <div className="space-y-1">
                      {cardPayments.map((p) => {
                        const acc = state.accounts.find((a) => a.id === p.accountId);
                        return (
                          <div
                            key={p.id}
                            className="flex items-center justify-between gap-2 text-xs py-1 px-2.5 rounded-lg bg-canvas"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <CheckCircle2 className="h-3.5 w-3.5 text-positive shrink-0" />
                              <span className="text-ink-secondary truncate">
                                Fatura{' '}
                                <strong className="text-ink-primary font-medium">
                                  {formatMonthLabel(p.billingMonth)}
                                </strong>{' '}
                                · descontado de{' '}
                                <strong className="text-ink-primary font-medium">
                                  {acc?.name || 'Conta'}
                                </strong>{' '}
                                em {formatDateBR(p.paidOn)}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-semibold text-positive tabular-nums">
                                {formatBRL(p.amount)}
                              </span>
                              <button
                                type="button"
                                onClick={() => deleteCardBillPayment(p.id)}
                                title="Estornar pagamento e devolver saldo para a conta"
                                className="inline-flex items-center gap-1 text-[11px] text-ink-muted hover:text-negative transition-colors cursor-pointer"
                              >
                                <RotateCcw className="h-3 w-3" />
                                Estornar
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="text-[11px] text-ink-muted flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-hairline">
                  <span className="inline-flex flex-wrap items-center gap-1.5">
                    <span>
                      Fatura atual:{' '}
                      <strong className="text-ink-primary tabular-nums">
                        {formatBRL(currentBill)}
                      </strong>
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full font-medium ${
                        BILL_STATUS_META[currentLifecycle.status].pillClass
                      }`}
                    >
                      {currentLifecycle.status === 'partial'
                        ? `Parcial · falta ${formatBRL(currentLifecycle.remaining)}`
                        : BILL_STATUS_META[currentLifecycle.status].label}
                    </span>
                    {defaultPayAcc && (
                      <span className="text-ink-muted">· Padrão: {defaultPayAcc.name}</span>
                    )}
                  </span>
                  <span>Limite total: {formatBRL(card.limit)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <CardBillDetailModal
        open={Boolean(detailBillTarget)}
        card={
          detailBillTarget
            ? state.creditCards.find((c) => c.id === detailBillTarget.cardId) || null
            : null
        }
        billingMonth={detailBillTarget?.billingMonth || ''}
        transactions={state.transactions}
        categories={state.categories}
        accounts={state.accounts}
        cardBillPayments={state.cardBillPayments}
        billStatusMeta={BILL_STATUS_META}
        canPay={payableAccounts.length > 0}
        onChangeMonth={(nextMonth) =>
          setDetailBillTarget((prev) => (prev ? { ...prev, billingMonth: nextMonth } : null))
        }
        onPayBill={(card, month) => openPayBillForm(card, month)}
        onDeletePayment={deleteCardBillPayment}
        onClose={() => setDetailBillTarget(null)}
      />
    </div>
  );
};
