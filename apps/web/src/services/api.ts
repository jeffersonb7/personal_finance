import {
  Account,
  Category,
  CreditCard,
  CreditCardBillPayment,
  FinanceState,
  FinancialGoal,
  MaterializeRecurringOverride,
  PurchaseSimulationInput,
  RecurringRule,
  RecurringRuleUpdateInput,
  ScenarioConfig,
  Transaction,
} from '../types/finance';

const API_BASE =
  (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_URL ||
  'http://localhost:4000/api/v1';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  currency: string;
  safety_threshold_cents: number;
}

export class ApiError extends Error {
  status: number;
  fieldErrors: Record<string, string[]>;
  constructor(message: string, status: number, fieldErrors: Record<string, string[]> = {}) {
    super(message);
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

const toCents = (val: number) => Math.round(val * 100);
const fromCents = (cents: number | null | undefined) => Math.round(cents || 0) / 100;

function extractFriendlyError(json: any, status: number): {
  message: string;
  fieldErrors: Record<string, string[]>;
} {
  const errs = json?.errors;
  if (!errs || typeof errs !== 'object') {
    return { message: `Não foi possível concluir a solicitação (erro ${status}).`, fieldErrors: {} };
  }

  const fieldErrors: Record<string, string[]> =
    errs.fields && typeof errs.fields === 'object' ? errs.fields : {};

  if (typeof errs.detail === 'string' && errs.detail.trim()) {
    return { message: errs.detail, fieldErrors };
  }

  // Fallback for flat field error maps
  const flatFields: Record<string, string[]> = {};
  const parts: string[] = [];
  for (const [k, v] of Object.entries(errs)) {
    if (Array.isArray(v)) {
      flatFields[k] = v.map(String);
      parts.push(`${k}: ${v.join(', ')}`);
    }
  }
  return {
    message: parts.length > 0 ? parts.join(' · ') : `Erro na solicitação (${status}).`,
    fieldErrors: Object.keys(fieldErrors).length > 0 ? fieldErrors : flatFields,
  };
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string>),
  };

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers,
      credentials: 'include', // Sends HttpOnly session cookie securely (XSS-resistant)
    });
  } catch {
    throw new ApiError(
      'Não foi possível conectar ao servidor. Verifique se a API está ativa e tente novamente.',
      0
    );
  }

  if (res.status === 204) {
    return undefined as unknown as T;
  }

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const { message, fieldErrors } = extractFriendlyError(json, res.status);
    throw new ApiError(message, res.status, fieldErrors);
  }
  return json as T;
}

export const api = {
  async register(email: string, name: string, password: string) {
    const res = await request<{ data: { user: AuthUser } }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, name, password }),
    });
    return res.data.user;
  },

  async login(email: string, password: string) {
    const res = await request<{ data: { user: AuthUser } }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    return res.data.user;
  },

  async logout() {
    await request('/auth/logout', { method: 'POST' });
  },

  async me() {
    const res = await request<{ data: AuthUser }>('/auth/me');
    return res.data;
  },

  async fetchFullState(user: AuthUser): Promise<{ state: FinanceState; scenarios: ScenarioConfig[] }> {
    const [catsRes, accsRes, cardsRes, billPaymentsRes, txsRes, rulesRes, goalsRes, scensRes] =
      await Promise.all([
        request<{ data: any[] }>('/categories'),
        request<{ data: any[] }>('/accounts'),
        request<{ data: any[] }>('/credit_cards'),
        request<{ data: any[] }>('/card_bill_payments'),
        request<{ data: any[] }>('/transactions'),
        request<{ data: any[] }>('/recurring_rules'),
        request<{ data: any[] }>('/goals'),
        request<{ data: any[] }>('/scenarios'),
      ]);

    const categories: Category[] = catsRes.data.map((c) => ({
      id: c.id,
      name: c.name,
      type: c.type,
      bucket: c.bucket,
      color: c.color,
      icon: c.icon,
      monthlyBudget: fromCents(c.monthly_budget_cents),
    }));

    const accounts: Account[] = accsRes.data.map((a) => ({
      id: a.id,
      name: a.name,
      institution: a.institution,
      type: a.type,
      balance: fromCents(a.balance_cents),
      color: a.color,
      annualYieldRate: a.annual_yield_bps ? a.annual_yield_bps / 100 : undefined,
      includeInLiquidity: a.include_in_liquidity,
    }));

    const creditCards: CreditCard[] = cardsRes.data.map((c) => ({
      id: c.id,
      name: c.name,
      institution: c.institution,
      brand: c.brand,
      limit: fromCents(c.limit_cents),
      closingDay: c.closing_day,
      dueDay: c.due_day,
      color: c.color,
      defaultAccountId: c.default_payment_account_id || accounts[0]?.id || '',
    }));

    const cardBillPayments: CreditCardBillPayment[] = billPaymentsRes.data.map((p) => ({
      id: p.id,
      creditCardId: p.credit_card_id,
      accountId: p.account_id,
      billingMonth: p.billing_month,
      amount: fromCents(p.amount_cents),
      paidOn: p.paid_on,
      notes: p.notes || undefined,
    }));

    const transactions: Transaction[] = txsRes.data.map((t) => ({
      id: t.id,
      description: t.description,
      amount: fromCents(t.amount_cents),
      type: t.type,
      date: t.occurred_on,
      categoryId: t.category_id,
      accountId: t.account_id || undefined,
      toAccountId: t.to_account_id || undefined,
      creditCardId: t.credit_card_id || undefined,
      billingMonth: t.billing_month || undefined,
      status: t.status,
      installmentGroupId: t.installment_group_id || undefined,
      installmentNumber: t.installment_number || undefined,
      totalInstallments: t.total_installments || undefined,
      recurringRuleId: t.recurring_rule_id || undefined,
      notes: t.notes || undefined,
      tags: t.tags || [],
    }));

    const recurringRules: RecurringRule[] = rulesRes.data.map((r) => ({
      id: r.id,
      description: r.description,
      amount: fromCents(r.amount_cents),
      type: r.type,
      categoryId: r.category_id,
      accountId: r.account_id || undefined,
      creditCardId: r.credit_card_id || undefined,
      frequency: r.frequency,
      dayOfMonth: r.day_of_month,
      startDate: r.start_date,
      endDate: r.end_date || undefined,
      active: r.active,
      isFixed: r.is_fixed,
      amountChanges: Array.isArray(r.amount_changes)
        ? r.amount_changes.map((c: any) => ({
            id: c.id,
            recurringRuleId: c.recurring_rule_id,
            amount: fromCents(c.amount_cents),
            effectiveFrom: c.effective_from,
            note: c.note || undefined,
          }))
        : [],
    }));

    const goals: FinancialGoal[] = goalsRes.data.map((g) => ({
      id: g.id,
      name: g.name,
      targetAmount: fromCents(g.target_amount_cents),
      currentAmount: fromCents(g.current_amount_cents),
      monthlyContribution: fromCents(g.monthly_contribution_cents),
      deadline: g.deadline,
      color: g.color,
      priority: g.priority,
    }));

    const scenarios: ScenarioConfig[] = scensRes.data.map((s) => ({
      id: s.id,
      name: s.name,
      incomeDeltaPercent: s.income_delta_bps / 100,
      variableExpenseCutPercent: s.variable_expense_cut_bps / 100,
      extraMonthlyInvestment: fromCents(s.extra_monthly_investment_cents),
      annualInvestmentReturn: s.annual_investment_return_bps / 100,
      annualInflationRate: s.annual_inflation_bps / 100,
      oneTimeEventAmount: fromCents(s.one_time_event_amount_cents),
      oneTimeEventMonthOffset: s.one_time_event_month_offset,
      oneTimeEventLabel: s.one_time_event_label || 'Evento extraordinário',
      incomePauseMonths: s.income_pause_months,
      safetyThreshold: fromCents(user.safety_threshold_cents),
    }));

    return {
      state: {
        accounts,
        creditCards,
        cardBillPayments,
        categories,
        transactions,
        recurringRules,
        goals,
        safetyThreshold: fromCents(user.safety_threshold_cents),
      },
      scenarios,
    };
  },

  createAccount(acc: Omit<Account, 'id'>) {
    return request('/accounts', {
      method: 'POST',
      body: JSON.stringify({
        name: acc.name,
        institution: acc.institution,
        type: acc.type,
        balance_cents: toCents(acc.balance),
        annual_yield_bps: Math.round((acc.annualYieldRate || 0) * 100),
        include_in_liquidity: acc.includeInLiquidity,
        color: acc.color,
      }),
    });
  },

  updateAccountBalance(id: string, balance: number, annualYieldRate?: number) {
    const payload: Record<string, unknown> = { balance_cents: toCents(balance) };
    if (annualYieldRate !== undefined) {
      payload.annual_yield_bps = Math.max(0, Math.round(annualYieldRate * 100));
    }
    return request(`/accounts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  updateAccount(id: string, acc: Partial<Omit<Account, 'id'>>) {
    const payload: Record<string, unknown> = {};
    if (acc.name !== undefined) payload.name = acc.name;
    if (acc.institution !== undefined) payload.institution = acc.institution;
    if (acc.type !== undefined) payload.type = acc.type;
    if (acc.balance !== undefined) payload.balance_cents = toCents(acc.balance);
    if (acc.annualYieldRate !== undefined) {
      payload.annual_yield_bps = Math.max(0, Math.round(acc.annualYieldRate * 100));
    }
    if (acc.includeInLiquidity !== undefined) {
      payload.include_in_liquidity = acc.includeInLiquidity;
    }
    if (acc.color !== undefined) payload.color = acc.color;
    return request(`/accounts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  archiveAccount(id: string) {
    return request(`/accounts/${id}`, { method: 'DELETE' });
  },

  createCreditCard(card: Omit<CreditCard, 'id'>) {
    return request('/credit_cards', {
      method: 'POST',
      body: JSON.stringify({
        name: card.name,
        institution: card.institution,
        brand: card.brand,
        limit_cents: toCents(card.limit),
        closing_day: card.closingDay,
        due_day: card.dueDay,
        color: card.color,
        default_payment_account_id: card.defaultAccountId || null,
      }),
    });
  },

  updateCreditCard(id: string, card: Partial<Omit<CreditCard, 'id'>>) {
    const payload: Record<string, unknown> = {};
    if (card.name !== undefined) payload.name = card.name;
    if (card.institution !== undefined) payload.institution = card.institution;
    if (card.brand !== undefined) payload.brand = card.brand;
    if (card.limit !== undefined) payload.limit_cents = toCents(card.limit);
    if (card.closingDay !== undefined) payload.closing_day = card.closingDay;
    if (card.dueDay !== undefined) payload.due_day = card.dueDay;
    if (card.color !== undefined) payload.color = card.color;
    if (card.defaultAccountId !== undefined) {
      payload.default_payment_account_id = card.defaultAccountId || null;
    }
    return request(`/credit_cards/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  archiveCreditCard(id: string) {
    return request(`/credit_cards/${id}`, { method: 'DELETE' });
  },

  payCreditCardBill(input: {
    creditCardId: string;
    accountId: string;
    billingMonth: string;
    amount: number;
    paidOn: string;
    notes?: string;
  }) {
    return request(`/credit_cards/${input.creditCardId}/bill_payments`, {
      method: 'POST',
      body: JSON.stringify({
        account_id: input.accountId,
        billing_month: input.billingMonth,
        amount_cents: toCents(input.amount),
        paid_on: input.paidOn,
        notes: input.notes?.trim() || null,
      }),
    });
  },

  updateCardBillPayment(
    paymentId: string,
    input: {
      amount: number;
      paidOn?: string;
      notes?: string;
    }
  ) {
    const body: Record<string, unknown> = {
      amount_cents: toCents(input.amount),
    };
    if (input.paidOn !== undefined) body.paid_on = input.paidOn;
    if (input.notes !== undefined) body.notes = input.notes.trim() || null;

    return request(`/card_bill_payments/${paymentId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },

  deleteCardBillPayment(paymentId: string) {
    return request(`/card_bill_payments/${paymentId}`, { method: 'DELETE' });
  },

  createTransaction(input: {
    description: string;
    amount: number;
    type: Transaction['type'];
    date: string;
    categoryId: string;
    accountId?: string;
    toAccountId?: string;
    creditCardId?: string;
    status: Transaction['status'];
    installments?: number;
    notes?: string;
  }) {
    return request('/transactions', {
      method: 'POST',
      body: JSON.stringify({
        description: input.description,
        amount_cents: toCents(input.amount),
        type: input.type,
        occurred_on: input.date,
        category_id: input.categoryId,
        account_id: input.accountId || null,
        to_account_id: input.toAccountId || null,
        credit_card_id: input.creditCardId || null,
        status: input.status,
        total_installments: input.installments && input.installments > 1 ? input.installments : undefined,
        notes: input.notes?.trim() || null,
      }),
    });
  },

  updateTransactionStatus(id: string, status: Transaction['status']) {
    return request(`/transactions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  updateTransaction(
    id: string,
    input: {
      description: string;
      amount: number;
      type: Transaction['type'];
      date: string;
      categoryId: string;
      accountId?: string;
      creditCardId?: string;
      billingMonth?: string | null;
      status: Transaction['status'];
      notes?: string;
    }
  ) {
    return request(`/transactions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        description: input.description,
        amount_cents: toCents(input.amount),
        type: input.type,
        occurred_on: input.date,
        category_id: input.categoryId,
        account_id: input.accountId || null,
        credit_card_id: input.creditCardId || null,
        billing_month: input.creditCardId ? input.billingMonth || input.date.slice(0, 7) : null,
        status: input.status,
        notes: input.notes?.trim() || null,
      }),
    });
  },

  deleteTransaction(id: string, deleteGroup = false) {
    return request(`/transactions/${id}${deleteGroup ? '?delete_group=true' : ''}`, {
      method: 'DELETE',
    });
  },

  importCSV(accountId: string, csv: string) {
    return request<{ data: { imported: number; duplicates_skipped: number; errors: unknown[] } }>(
      '/transactions/import',
      {
        method: 'POST',
        body: JSON.stringify({ account_id: accountId, csv }),
      }
    );
  },

  createCategory(cat: Omit<Category, 'id'>) {
    return request('/categories', {
      method: 'POST',
      body: JSON.stringify({
        name: cat.name,
        type: cat.type,
        bucket: cat.bucket,
        monthly_budget_cents: toCents(cat.monthlyBudget || 0),
        color: cat.color,
        icon: cat.icon,
      }),
    });
  },

  updateCategoryBudget(categoryId: string, monthlyBudget: number) {
    return request(`/categories/${categoryId}`, {
      method: 'PATCH',
      body: JSON.stringify({ monthly_budget_cents: toCents(monthlyBudget) }),
    });
  },

  deleteCategory(categoryId: string) {
    return request(`/categories/${categoryId}`, { method: 'DELETE' });
  },

  createRecurringRule(rule: Omit<RecurringRule, 'id'>) {
    return request('/recurring_rules', {
      method: 'POST',
      body: JSON.stringify({
        description: rule.description,
        amount_cents: toCents(rule.amount),
        type: rule.type,
        category_id: rule.categoryId,
        account_id: rule.accountId || null,
        credit_card_id: rule.creditCardId || null,
        frequency: rule.frequency,
        day_of_month: rule.dayOfMonth,
        start_date: rule.startDate,
        end_date: rule.endDate || null,
        is_fixed: rule.isFixed,
        active: rule.active,
      }),
    });
  },

  updateRecurringRule(id: string, input: RecurringRuleUpdateInput) {
    const payload: Record<string, unknown> = {};
    if (input.description !== undefined) payload.description = input.description.trim();
    if (input.amount !== undefined) payload.amount_cents = toCents(input.amount);
    if (input.type !== undefined) payload.type = input.type;
    if (input.categoryId !== undefined) payload.category_id = input.categoryId;
    if (input.accountId !== undefined) payload.account_id = input.accountId || null;
    if (input.creditCardId !== undefined) payload.credit_card_id = input.creditCardId || null;
    if (input.frequency !== undefined) payload.frequency = input.frequency;
    if (input.dayOfMonth !== undefined) payload.day_of_month = input.dayOfMonth;
    if (input.active !== undefined) payload.active = input.active;
    return request(`/recurring_rules/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  toggleRecurringRule(id: string, active: boolean) {
    return request(`/recurring_rules/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ active }),
    });
  },

  deleteRecurringRule(id: string) {
    return request(`/recurring_rules/${id}`, { method: 'DELETE' });
  },

  createRecurringRuleAmountChange(
    ruleId: string,
    input: { amount: number; effectiveFrom: string; note?: string }
  ) {
    return request(`/recurring_rules/${ruleId}/amount_changes`, {
      method: 'POST',
      body: JSON.stringify({
        amount_cents: toCents(input.amount),
        effective_from: input.effectiveFrom,
        note: input.note?.trim() || null,
      }),
    });
  },

  updateRecurringRuleAmountChange(
    ruleId: string,
    changeId: string,
    input: { amount?: number; effectiveFrom?: string; note?: string }
  ) {
    const payload: Record<string, unknown> = {};
    if (input.amount !== undefined) payload.amount_cents = toCents(input.amount);
    if (input.effectiveFrom !== undefined) payload.effective_from = input.effectiveFrom;
    if (input.note !== undefined) payload.note = input.note.trim() || null;
    return request(`/recurring_rules/${ruleId}/amount_changes/${changeId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  deleteRecurringRuleAmountChange(ruleId: string, changeId: string) {
    return request(`/recurring_rules/${ruleId}/amount_changes/${changeId}`, {
      method: 'DELETE',
    });
  },

  materializeRecurringRules(
    month: string,
    ruleId?: string,
    status: Transaction['status'] = 'cleared',
    overrides?: MaterializeRecurringOverride
  ) {
    const path = ruleId
      ? `/recurring_rules/${ruleId}/materialize`
      : '/recurring_rules/materialize';
    const payload: Record<string, unknown> = {
      month,
      status: overrides?.status || status,
    };
    if (ruleId && overrides) {
      if (overrides.description !== undefined) payload.description = overrides.description.trim();
      if (overrides.amount !== undefined) payload.amount_cents = toCents(overrides.amount);
      if (overrides.occurredOn !== undefined) payload.occurred_on = overrides.occurredOn;
      if (overrides.categoryId !== undefined) payload.category_id = overrides.categoryId;
      if (overrides.accountId !== undefined) payload.account_id = overrides.accountId || null;
      if (overrides.creditCardId !== undefined) payload.credit_card_id = overrides.creditCardId || null;
      if (overrides.billingMonth !== undefined) payload.billing_month = overrides.billingMonth || null;
    }
    return request<{ data: { month: string; created: number; skipped: number } }>(path, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  createGoal(goal: Omit<FinancialGoal, 'id'>) {
    return request('/goals', {
      method: 'POST',
      body: JSON.stringify({
        name: goal.name,
        target_amount_cents: toCents(goal.targetAmount),
        current_amount_cents: toCents(goal.currentAmount),
        monthly_contribution_cents: toCents(goal.monthlyContribution),
        deadline: goal.deadline,
        color: goal.color,
        priority: goal.priority,
      }),
    });
  },

  updateGoalProgress(id: string, currentAmount: number) {
    return request(`/goals/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ current_amount_cents: toCents(currentAmount) }),
    });
  },

  deleteGoal(id: string) {
    return request(`/goals/${id}`, { method: 'DELETE' });
  },

  createScenario(sc: Omit<ScenarioConfig, 'id'>) {
    return request('/scenarios', {
      method: 'POST',
      body: JSON.stringify({
        name: sc.name,
        income_delta_bps: Math.round(sc.incomeDeltaPercent * 100),
        variable_expense_cut_bps: Math.round(sc.variableExpenseCutPercent * 100),
        extra_monthly_investment_cents: toCents(sc.extraMonthlyInvestment),
        annual_investment_return_bps: Math.round(sc.annualInvestmentReturn * 100),
        annual_inflation_bps: Math.round(sc.annualInflationRate * 100),
        one_time_event_amount_cents: toCents(sc.oneTimeEventAmount),
        one_time_event_month_offset: sc.oneTimeEventMonthOffset,
        one_time_event_label: sc.oneTimeEventLabel,
        income_pause_months: sc.incomePauseMonths,
      }),
    });
  },

  deleteScenario(id: string) {
    return request(`/scenarios/${id}`, { method: 'DELETE' });
  },

  previewPurchase(input: PurchaseSimulationInput) {
    return request<{ data: Record<string, unknown> }>('/projections/preview-purchase', {
      method: 'POST',
      body: JSON.stringify({
        description: input.description,
        amount_cents: toCents(input.amount),
        purchase_date: input.purchaseDate,
        payment_method: input.paymentMethod,
        account_id: input.paymentMethod === 'account' ? input.accountId || null : null,
        credit_card_id: input.paymentMethod === 'credit_card' ? input.creditCardId || null : null,
        installments: input.paymentMethod === 'credit_card' ? input.installments : 1,
        months: input.months,
      }),
    });
  },
};
