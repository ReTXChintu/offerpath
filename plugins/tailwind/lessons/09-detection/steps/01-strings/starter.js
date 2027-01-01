const COLOURS = { paid: 'green', pending: 'amber', failed: 'red' };

export function badgeClass(status) {
  const colour = COLOURS[status] ?? 'slate';
  return `rounded-full px-3 py-1 text-sm bg-${colour}-700`;
}
