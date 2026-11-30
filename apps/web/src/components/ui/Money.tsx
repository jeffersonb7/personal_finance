import React from 'react';

interface MoneyProps {
  value: number;
  className?: string;
  showSign?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'hero';
  mutedCents?: boolean;
}

/**
 * Editorial financial numeral display:
 * Softens the "R$" prefix and decimal cents so the main integer reads instantaneously.
 */
export const Money: React.FC<MoneyProps> = ({
  value,
  className = '',
  showSign = false,
  size = 'md',
  mutedCents = true,
}) => {
  const isNegative = value < 0;
  const absVal = Math.abs(value);
  const formatted = new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(absVal);

  const [integerPart, decimalPart] = formatted.split(',');
  const sign = isNegative ? '−' : showSign && value > 0 ? '+' : '';

  const sizeClasses = {
    sm: { main: 'text-xs font-medium', prefix: 'text-[10px]', cents: 'text-[10px]' },
    md: { main: 'text-sm font-semibold', prefix: 'text-xs', cents: 'text-xs' },
    lg: { main: 'text-xl font-semibold tracking-tight', prefix: 'text-sm font-normal', cents: 'text-sm font-normal' },
    hero: { main: 'text-3xl sm:text-4xl font-semibold tracking-tight', prefix: 'text-lg sm:text-xl font-normal', cents: 'text-lg sm:text-xl font-normal' },
  }[size];

  return (
    <span className={`tabular-nums inline-flex items-baseline ${sizeClasses.main} ${className}`}>
      {sign && <span className="mr-0.5">{sign}</span>}
      <span className={`${sizeClasses.prefix} text-[#94949C] mr-1`}>R$</span>
      <span>{integerPart}</span>
      {decimalPart && (
        <span className={`${sizeClasses.cents} ${mutedCents ? 'text-[#94949C]' : ''}`}>
          ,{decimalPart}
        </span>
      )}
    </span>
  );
};
