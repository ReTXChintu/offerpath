interface Order {
  id: string;
  total: number;
  items: string[];
}

function isOrder(value: unknown): value is Order {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string' &&
    'total' in value &&
    typeof value.total === 'number' &&
    'items' in value &&
    Array.isArray(value.items)
  );
}

function sumTotals(items: unknown[]): number {
  return items.filter(isOrder).reduce((sum, order) => sum + order.total, 0);
}
