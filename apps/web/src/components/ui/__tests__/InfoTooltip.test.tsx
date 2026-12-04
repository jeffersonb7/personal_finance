// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InfoTooltip } from '../InfoTooltip';
import { METRIC_HELP, MetricHelpKey } from '../../../data/metricHelp';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('METRIC_HELP catalog', () => {
  const expectedKeys: MetricHelpKey[] = [
    'netWorth',
    'safeToSpend',
    'monthCashFlow',
    'runwayDays',
    'shortTermProjection30d',
    'upcomingCommitments',
    'monthlyExpensesByCategory',
    'estimatedMonthlyYield',
    'cardCommittedLimit',
    'cardFutureBills',
    'rule503020',
    'budgetEnvelope',
    'recurringRulesImpact',
    'goalProgress',
    'projectionShortTerm',
    'projectionLongTerm',
    'scenarioDelta',
    'safetyThreshold',
    'filteredTotals',
    'installmentsRemaining',
    'cardSpendingTimeline',
  ];

  it('contains all expected metric keys with non-empty PT-BR title, description, formula, and scope', () => {
    expect(Object.keys(METRIC_HELP).sort()).toEqual([...expectedKeys].sort());

    for (const key of expectedKeys) {
      const entry = METRIC_HELP[key];
      expect(entry.title.trim().length, `${key}.title`).toBeGreaterThan(2);
      expect(entry.description.trim().length, `${key}.description`).toBeGreaterThan(10);
      expect(entry.formula.trim().length, `${key}.formula`).toBeGreaterThan(5);
      expect(entry.scope.trim().length, `${key}.scope`).toBeGreaterThan(10);
    }
  });
});

describe('InfoTooltip component', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.useRealTimers();
  });

  const renderTooltip = (props: React.ComponentProps<typeof InfoTooltip>) => {
    act(() => {
      root.render(<InfoTooltip {...props} />);
    });
    const button = container.querySelector('button');
    if (!button) throw new Error('Expected trigger button to be rendered');
    return button;
  };

  it('exposes accessible attributes and opens/closes on click and outside click', () => {
    const button = renderTooltip({ metricKey: 'netWorth' });

    expect(button.getAttribute('aria-label')).toBe('Mais informações sobre Patrimônio líquido');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.getAttribute('aria-describedby')).toBeNull();
    expect(document.querySelector('[role="tooltip"]')).toBeNull();

    act(() => {
      button.click();
    });

    const tooltip = document.querySelector('[role="tooltip"]');
    expect(tooltip).not.toBeNull();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(button.getAttribute('aria-describedby')).toBe(tooltip?.id);
    expect(tooltip?.textContent).toContain(METRIC_HELP.netWorth.title);
    expect(tooltip?.textContent).toContain(METRIC_HELP.netWorth.formula);
    expect(tooltip?.textContent).toContain(METRIC_HELP.netWorth.scope);

    // Click outside closes the tooltip
    act(() => {
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    });

    expect(document.querySelector('[role="tooltip"]')).toBeNull();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.getAttribute('aria-describedby')).toBeNull();
  });

  it('opens on hover and closes on mouse leave', () => {
    vi.useFakeTimers();
    const button = renderTooltip({ metricKey: 'safeToSpend' });

    act(() => {
      button.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    });

    expect(document.querySelector('[role="tooltip"]')?.textContent).toContain('Livre para gastar');

    act(() => {
      button.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
      vi.advanceTimersByTime(120);
    });

    expect(document.querySelector('[role="tooltip"]')).toBeNull();
  });

  it('opens on keyboard focus and closes on Escape or blur', () => {
    const button = renderTooltip({ metricKey: 'runwayDays' });

    act(() => {
      button.focus();
      button.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
    });

    expect(document.querySelector('[role="tooltip"]')?.textContent).toContain('Autonomia (Runway)');

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    expect(document.querySelector('[role="tooltip"]')).toBeNull();
    expect(button.getAttribute('aria-expanded')).toBe('false');

    // Re-focus opens again and blur closes it
    act(() => {
      button.blur();
    });
    act(() => {
      button.focus();
    });
    expect(document.querySelector('[role="tooltip"]')).not.toBeNull();

    act(() => {
      button.blur();
    });
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
  });

  it('clamps tooltip coordinates within viewport bounds on narrow mobile screens', () => {
    Object.defineProperty(window, 'innerWidth', { value: 360, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 640, configurable: true });

    const button = renderTooltip({ metricKey: 'filteredTotals' });
    button.getBoundingClientRect = () =>
      ({
        top: 20,
        bottom: 36,
        left: 340,
        right: 356,
        width: 16,
        height: 16,
        x: 340,
        y: 20,
        toJSON: () => ({}),
      }) as DOMRect;

    act(() => {
      button.click();
    });

    const tooltip = document.querySelector('[role="tooltip"]') as HTMLElement | null;
    expect(tooltip).not.toBeNull();
    const left = parseFloat(tooltip?.style.left || '0');
    const top = parseFloat(tooltip?.style.top || '0');
    expect(left).toBeGreaterThanOrEqual(12);
    expect(left + 288).toBeLessThanOrEqual(360 - 12);
    expect(top).toBeGreaterThanOrEqual(12);
  });
});
