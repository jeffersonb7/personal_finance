import { Account, Category, CreditCard, TransactionType } from '../types/finance';
import { toISODate } from './formatters';

export interface ParsedQuickEntry {
  description: string;
  amount: number | null;
  type: TransactionType;
  installments: number;
  categoryId?: string;
  accountId?: string;
  creditCardId?: string;
  date: string;
  confidence: 'high' | 'medium' | 'low';
}

const CATEGORY_KEYWORDS: Record<string, string[]> = {
  cat_food: ['mercado', 'supermercado', 'ifood', 'restaurante', 'padaria', 'almoço', 'almoco', 'jantar', 'café', 'cafe', 'lanche', 'pizza', 'açougue'],
  cat_housing: ['aluguel', 'condominio', 'condomínio', 'luz', 'energia', 'água', 'agua', 'internet', 'gás', 'gas', 'iptu'],
  cat_transport: ['uber', '99', 'gasolina', 'combustivel', 'combustível', 'estacionamento', 'metrô', 'metro', 'ônibus', 'onibus', 'pedágio', 'ipva'],
  cat_health: ['farmácia', 'farmacia', 'médico', 'medico', 'plano', 'academia', 'dentista', 'remédio', 'remedio', 'consulta'],
  cat_leisure: ['cinema', 'netflix', 'spotify', 'viagem', 'bar', 'show', 'streaming', 'jogo', 'steam', 'lazer', 'livro'],
  cat_shopping: ['amazon', 'mercado livre', 'roupa', 'tênis', 'tenis', 'notebook', 'celular', 'shopping', 'loja', 'eletrônico', 'presente'],
  cat_education: ['curso', 'faculdade', 'livro', 'udemy', 'escola', 'inglês', 'ingles', 'mentoria'],
  cat_salary: ['salário', 'salario', 'pagamento', 'holerite', 'adiantamento'],
  cat_freelance: ['freela', 'freelance', 'projeto', 'consultoria', 'bônus', 'bonus', 'dividendo', 'rendimento', 'pix recebido'],
};

const INCOME_KEYWORDS = ['salário', 'salario', 'freela', 'freelance', 'recebi', 'recebido', 'rendimento', 'dividendo', 'bônus', 'bonus', 'reembolso', '+'];

const BENEFIT_PHRASES = [
  'vale alimentação',
  'vale alimentacao',
  'vale refeição',
  'vale refeicao',
  'cartão alimentação',
  'cartao alimentacao',
  'cartão refeição',
  'cartao refeicao',
  'benefício',
  'beneficio',
  'alelo',
  'ticket',
  'sodexo',
  'pluxee',
  'flash',
  'caju',
  'swile',
];

const BENEFIT_REGEX = /\b(va|vr|vale)\b/i;

/**
 * Parses natural Brazilian Portuguese quick entries like:
 * - "Mercado 185,50 nubank"
 * - "Notebook 3600 12x cartão"
 * - "Freela design +1200 itau"
 * - "Uber 28.90"
 */
export function parseQuickEntry(
  rawInput: string,
  categories: Category[],
  accounts: Account[],
  creditCards: CreditCard[]
): ParsedQuickEntry {
  const text = rawInput.trim();
  const lower = text.toLowerCase();

  // 1. Detect installments (e.g., "12x", "3 x")
  let installments = 1;
  const instMatch = text.match(/\b(\d{1,2})\s*x\b/i);
  if (instMatch) {
    const parsed = parseInt(instMatch[1], 10);
    if (parsed >= 2 && parsed <= 48) {
      installments = parsed;
    }
  }

  // 2. Detect amount (supports 1.250,50 | 185,50 | 185.50 | 3600)
  // Remove installment token before extracting amount
  const withoutInstallment = instMatch ? text.replace(instMatch[0], ' ') : text;
  const amountMatches = withoutInstallment.match(/[+-]?\s*(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})|\d+(?:[.,]\d{1,2})?)/i);
  let amount: number | null = null;
  let explicitSign: '+' | '-' | null = null;

  if (amountMatches) {
    const fullMatch = amountMatches[0].trim();
    if (fullMatch.startsWith('+')) explicitSign = '+';
    if (fullMatch.startsWith('-')) explicitSign = '-';
    const rawNum = amountMatches[1];
    // Brazilian format normalization
    const normalized = rawNum.includes(',')
      ? rawNum.replace(/\./g, '').replace(',', '.')
      : rawNum;
    const val = parseFloat(normalized);
    if (!Number.isNaN(val) && val > 0) {
      amount = val;
    }
  }

  // 3. Detect type (income vs expense)
  let type: TransactionType = 'expense';
  if (explicitSign === '+' || INCOME_KEYWORDS.some((kw) => lower.includes(kw))) {
    type = 'income';
  }

  // 4. Match benefit card (VA/VR), credit card, or bank account
  let creditCardId: string | undefined;
  let accountId: string | undefined;

  const benefitAccounts = accounts.filter((a) => a.type === 'benefit');
  const mentionsBenefit =
    BENEFIT_PHRASES.some((kw) => lower.includes(kw)) ||
    BENEFIT_REGEX.test(lower) ||
    benefitAccounts.some(
      (a) => lower.includes(a.name.toLowerCase()) || lower.includes(a.institution.toLowerCase())
    );

  if (mentionsBenefit && benefitAccounts.length > 0 && installments === 1) {
    const matchedBenefit = benefitAccounts.find(
      (a) => lower.includes(a.name.toLowerCase()) || lower.includes(a.institution.toLowerCase())
    );
    accountId = matchedBenefit?.id || benefitAccounts[0].id;
  }

  if (!accountId) {
    for (const card of creditCards) {
      if (lower.includes(card.name.toLowerCase()) || lower.includes(card.institution.toLowerCase())) {
        if (lower.includes('cartão') || lower.includes('cartao') || lower.includes('crédito') || lower.includes('credito') || installments > 1) {
          creditCardId = card.id;
          break;
        }
      }
    }

    if (!creditCardId && (lower.includes('cartão') || lower.includes('cartao') || lower.includes('crédito') || lower.includes('credito') || installments > 1)) {
      creditCardId = creditCards[0]?.id;
    }

    if (!creditCardId) {
      for (const acc of accounts) {
        if (lower.includes(acc.name.toLowerCase()) || lower.includes(acc.institution.toLowerCase())) {
          accountId = acc.id;
          break;
        }
      }
      if (!accountId) {
        accountId = accounts.find((a) => a.type === 'checking')?.id || accounts[0]?.id;
      }
    }
  }

  // 5. Match category
  let categoryId: string | undefined;
  for (const [catId, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    if (keywords.some((kw) => lower.includes(kw))) {
      const exists = categories.find((c) => c.id === catId);
      if (exists) {
        categoryId = exists.id;
        if (exists.type === 'income') type = 'income';
        break;
      }
    }
  }

  if (!categoryId) {
    categoryId = categories.find((c) => c.type === type)?.id;
  }

  // 6. Clean description
  let description = withoutInstallment;
  if (amountMatches) {
    description = description.replace(amountMatches[0], ' ');
  }
  description = description
    .replace(
      /\b(cartão alimentação|cartao alimentacao|cartão refeição|cartao refeicao|vale alimentação|vale alimentacao|vale refeição|vale refeicao|va|vr|cartão|cartao|crédito|credito|débito|debito|pix)\b/gi,
      ''
    )
    .replace(/\s+/g, ' ')
    .trim();

  if (!description) {
    const cat = categories.find((c) => c.id === categoryId);
    description = cat ? cat.name : 'Lançamento rápido';
  } else {
    description = description.charAt(0).toUpperCase() + description.slice(1);
  }

  const confidence: 'high' | 'medium' | 'low' =
    amount !== null && description.length > 1 ? 'high' : amount !== null ? 'medium' : 'low';

  return {
    description,
    amount,
    type,
    installments,
    categoryId,
    accountId,
    creditCardId,
    date: toISODate(new Date()),
    confidence,
  };
}
