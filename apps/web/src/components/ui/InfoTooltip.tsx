import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';
import { METRIC_HELP, MetricHelpEntry, MetricHelpKey } from '../../data/metricHelp';

export interface InfoTooltipProps {
  metricKey?: MetricHelpKey;
  title?: string;
  description?: string;
  formula?: string;
  scope?: string;
  ariaLabel?: string;
  className?: string;
}

const VIEWPORT_PADDING = 12;
const TOOLTIP_GAP = 8;
const DEFAULT_TOOLTIP_WIDTH = 288;

interface Coords {
  top: number;
  left: number;
  placement: 'top' | 'bottom';
}

export const InfoTooltip: React.FC<InfoTooltipProps> = ({
  metricKey,
  title,
  description,
  formula,
  scope,
  ariaLabel,
  className = '',
}) => {
  const baseEntry: MetricHelpEntry | undefined = metricKey ? METRIC_HELP[metricKey] : undefined;
  const resolvedTitle = title ?? baseEntry?.title ?? 'Informação';
  const resolvedDescription = description ?? baseEntry?.description ?? '';
  const resolvedFormula = formula ?? baseEntry?.formula;
  const resolvedScope = scope ?? baseEntry?.scope;

  const tooltipId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const closeTimeoutRef = useRef<number | null>(null);

  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [dismissedByEsc, setDismissedByEsc] = useState(false);
  const [coords, setCoords] = useState<Coords>({ top: 0, left: 0, placement: 'top' });

  const isOpen = !dismissedByEsc && (pinned || hovered || focused);

  const clearCloseTimeout = useCallback(() => {
    if (closeTimeoutRef.current !== null) {
      window.clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
  }, []);

  const closeAll = useCallback(() => {
    clearCloseTimeout();
    setHovered(false);
    setFocused(false);
    setPinned(false);
  }, [clearCloseTimeout]);

  const updatePosition = useCallback(() => {
    const triggerEl = triggerRef.current;
    if (!triggerEl) return;

    const triggerRect = triggerEl.getBoundingClientRect();
    const tooltipRect = tooltipRef.current?.getBoundingClientRect();
    const viewportWidth = window.innerWidth || 1024;
    const viewportHeight = window.innerHeight || 768;

    const maxAllowedWidth = Math.max(200, viewportWidth - VIEWPORT_PADDING * 2);
    const width = Math.min(tooltipRect?.width || DEFAULT_TOOLTIP_WIDTH, maxAllowedWidth);
    const height = tooltipRect?.height || 160;

    const spaceAbove = triggerRect.top;
    const spaceBelow = viewportHeight - triggerRect.bottom;
    const placement: 'top' | 'bottom' =
      spaceAbove >= height + TOOLTIP_GAP + VIEWPORT_PADDING || spaceAbove >= spaceBelow
        ? 'top'
        : 'bottom';

    const rawTop =
      placement === 'top'
        ? triggerRect.top - height - TOOLTIP_GAP
        : triggerRect.bottom + TOOLTIP_GAP;
    const top = Math.max(
      VIEWPORT_PADDING,
      Math.min(rawTop, viewportHeight - height - VIEWPORT_PADDING)
    );

    const triggerCenterX = triggerRect.left + triggerRect.width / 2;
    const rawLeft = triggerCenterX - width / 2;
    const left = Math.max(
      VIEWPORT_PADDING,
      Math.min(rawLeft, viewportWidth - width - VIEWPORT_PADDING)
    );

    setCoords({ top, left, placement });
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;

    const handleReposition = () => updatePosition();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setDismissedByEsc(true);
        closeAll();
      }
    };
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (
        triggerRef.current?.contains(target) ||
        tooltipRef.current?.contains(target)
      ) {
        return;
      }
      closeAll();
    };

    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);

    return () => {
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [isOpen, updatePosition, closeAll]);

  useEffect(() => {
    return () => clearCloseTimeout();
  }, [clearCloseTimeout]);

  const handleMouseEnter = () => {
    clearCloseTimeout();
    setDismissedByEsc(false);
    setHovered(true);
  };

  const handleMouseLeave = () => {
    clearCloseTimeout();
    closeTimeoutRef.current = window.setTimeout(() => {
      setHovered(false);
    }, 90);
  };

  const handleFocus = () => {
    setDismissedByEsc(false);
    setFocused(true);
  };

  const handleBlur = (event: React.FocusEvent<HTMLButtonElement>) => {
    const nextTarget = event.relatedTarget as Node | null;
    if (nextTarget && tooltipRef.current?.contains(nextTarget)) {
      return;
    }
    setFocused(false);
    setDismissedByEsc(false);
  };

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    clearCloseTimeout();
    setDismissedByEsc(false);
    setPinned((prev) => {
      const next = !prev;
      if (!next) {
        setHovered(false);
        setFocused(false);
      }
      return next;
    });
  };

  const handleButtonKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      event.stopPropagation();
      setDismissedByEsc(true);
      closeAll();
    }
  };

  const label = ariaLabel ?? `Mais informações sobre ${resolvedTitle}`;

  const tooltipNode = isOpen ? (
    <div
      ref={tooltipRef}
      id={tooltipId}
      role="tooltip"
      data-placement={coords.placement}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      style={{ top: `${coords.top}px`, left: `${coords.left}px` }}
      className="fixed z-50 w-72 max-w-[calc(100vw-24px)] rounded-xl bg-surface border border-hairline p-3.5 text-left shadow-[0_10px_28px_rgba(24,24,27,0.08)]"
    >
      <p className="text-xs font-semibold text-ink-primary leading-snug">{resolvedTitle}</p>
      {resolvedDescription && (
        <p className="mt-1 text-[11px] leading-relaxed text-ink-secondary">{resolvedDescription}</p>
      )}
      {resolvedFormula && (
        <div className="mt-2.5 rounded-lg bg-canvas border border-hairline px-2.5 py-1.5">
          <span className="block text-[10px] font-medium uppercase tracking-wide text-ink-muted">
            Fórmula
          </span>
          <p className="mt-0.5 text-[11px] font-medium text-ink-primary leading-snug tabular-nums">
            {resolvedFormula}
          </p>
        </div>
      )}
      {resolvedScope && (
        <p className="mt-2 text-[11px] leading-relaxed text-ink-muted">{resolvedScope}</p>
      )}
    </div>
  ) : null;

  return (
    <span className={`inline-flex items-center align-middle ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-expanded={isOpen}
        aria-describedby={isOpen ? tooltipId : undefined}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onClick={handleClick}
        onKeyDown={handleButtonKeyDown}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full text-ink-muted hover:text-ink-primary hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-projection transition-colors cursor-pointer"
      >
        <Info className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      {tooltipNode && typeof document !== 'undefined'
        ? createPortal(tooltipNode, document.body)
        : tooltipNode}
    </span>
  );
};
