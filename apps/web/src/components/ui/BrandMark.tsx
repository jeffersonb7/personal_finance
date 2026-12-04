import React from 'react';

interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: { box: 'h-7 w-7 rounded-lg', icon: 'h-4 w-4', text: 'text-[15px]' },
  md: { box: 'h-9 w-9 rounded-xl', icon: 'h-5 w-5', text: 'text-lg' },
  lg: { box: 'h-11 w-11 rounded-xl', icon: 'h-6 w-6', text: 'text-xl' },
};

export const BrandMark: React.FC<BrandMarkProps> = ({
  size = 'sm',
  showWordmark = false,
  className = '',
}) => {
  const s = SIZE_MAP[size];

  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <span
        className={`${s.box} bg-action-primary inline-flex items-center justify-center shrink-0 shadow-xs`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" fill="none" className={s.icon}>
          <path
            d="M7.5 6.5V16.5H16.5"
            stroke="#F8F8F6"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="16.5" cy="8.5" r="2.1" fill="#52B792" />
        </svg>
      </span>
      {showWordmark && (
        <span className={`${s.text} font-semibold tracking-tight text-ink-primary`}>
          Lianance
        </span>
      )}
    </span>
  );
};
