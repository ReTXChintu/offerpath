const BASE = 'rounded-lg font-medium text-white';

const VARIANTS = {
  primary: 'bg-blue-600',
  danger: 'bg-red-700',
};

const SIZES = {
  md: 'px-4 py-2 text-base',
  sm: 'px-3 py-1 text-sm',
};

export function buttonClass({ variant = 'primary', size = 'md', className = '' } = {}) {
  return [BASE, VARIANTS[variant], SIZES[size], className].filter(Boolean).join(' ');
}
