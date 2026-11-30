import { describe, expect, it } from 'vitest';
import { createSeedState } from '../../data/seed';
import { computeBillingMonth } from '../formatters';
import { parseQuickEntry } from '../quickParser';
import {
  computeFinancialSummary,
  DEFAULT_SCENARIO,
  generateLongTermProjection,
  generateShortTermProjection,
} from '../projections';

describe('FinVista Financial Engine', () => {
  it('computes Brazilian credit card billing month correctly around closingDay and dueDay', () => {
    // Card closes day 24, due day 1 (next calendar month)
    expect(computeBillingMonth('2026-05-10', 24, 1)).toBe('2026-06');
    expect(computeBillingMonth('2026-05-24', 24, 1)).toBe('2026-07');

    // Card closes day 12, due day 20 (same calendar month)
    expect(computeBillingMonth('2026-05-10', 12, 20)).toBe('2026-05');
    expect(computeBillingMonth('2026-05-15', 12, 20)).toBe('2026-06');
  });

  it('parses natural-language Portuguese quick entries with installments and accounts', () => {
    const seed = createSeedState();

    const p1 = parseQuickEntry('Notebook 3600 12x cartão', seed.categories, seed.accounts, seed.creditCards);
    expect(p1.amount).toBe(3600);
    expect(p1.installments).toBe(12);
    expect(p1.type).toBe('expense');
    expect(p1.creditCardId).toBeTruthy();

    const p2 = parseQuickEntry('Freela design +1250,50 itau', seed.categories, seed.accounts, seed.creditCards);
    expect(p2.amount).toBe(1250.5);
    expect(p2.type).toBe('income');
    expect(p2.categoryId).toBe('cat_freelance');
  });

  it('computes net worth, safe-to-spend, and runway days without NaN', () => {
    const seed = createSeedState();
    const summary = computeFinancialSummary(seed, new Date(2026, 4, 15));

    expect(summary.liquidBalance).toBeGreaterThan(0);
    expect(summary.netWorth).toBeGreaterThan(0);
    expect(summary.runwayDays).toBeGreaterThan(30);
    expect(Number.isNaN(summary.safeToSpend)).toBe(false);
  });

  it('generates short-term and long-term projections with What-If scenario divergence', () => {
    const seed = createSeedState();
    const refDate = new Date(2026, 4, 15);

    const stressScenario = {
      ...DEFAULT_SCENARIO,
      incomePauseMonths: 3,
      oneTimeEventAmount: -10000,
      oneTimeEventMonthOffset: 1,
    };

    const shortProj = generateShortTermProjection(seed, 60, stressScenario, refDate);
    expect(shortProj).toHaveLength(60);
    expect(shortProj[59].scenarioBalance).toBeLessThan(shortProj[59].baselineBalance);

    const optimisticScenario = {
      ...DEFAULT_SCENARIO,
      incomeDeltaPercent: 20,
      variableExpenseCutPercent: 20,
      extraMonthlyInvestment: 1500,
      annualInvestmentReturn: 13,
    };

    const longProj = generateLongTermProjection(seed, 36, optimisticScenario, refDate);
    expect(longProj).toHaveLength(36);
    expect(longProj[35].scenarioNetWorth).toBeGreaterThan(longProj[35].baselineNetWorth);
  });
});
