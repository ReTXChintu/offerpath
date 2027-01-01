const COLUMNS = {
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-4',
};

export function gridClass(columns) {
  return `grid gap-4 ${COLUMNS[columns] ?? 'grid-cols-1'}`;
}
