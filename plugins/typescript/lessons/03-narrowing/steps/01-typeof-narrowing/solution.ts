function formatValue(value: string | number | boolean | null): string {
  if (value === null) return '-';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number') return value.toFixed(2);
  return value ? 'yes' : 'no';
}
