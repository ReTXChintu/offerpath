const BASE = 'rounded-lg bg-blue-600 px-4 py-2 text-base font-medium text-white';

const VARIANTS = {
  primary: '',
  danger: 'bg-red-700',
};

const SIZES = {
  md: '',
  sm: 'px-3 py-1 text-sm',
};

export function buttonClass({ variant = 'primary', size = 'md', className } = {}) {
  return `${BASE} ${VARIANTS[variant]} ${SIZES[size]} ${className}`;
}
