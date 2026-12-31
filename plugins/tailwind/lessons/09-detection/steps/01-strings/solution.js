const COLOURS = {
  paid: 'bg-green-700',
  pending: 'bg-amber-700',
  failed: 'bg-red-700',
};

export function badgeClass(status) {
  const colour = COLOURS[status] ?? 'bg-slate-700';
  return `rounded-full px-3 py-1 text-sm ${colour}`;
}
