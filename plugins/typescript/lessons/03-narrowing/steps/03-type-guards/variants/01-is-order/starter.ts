interface Order {
  id: string;
  total: number;
  items: string[];
}

function isOrder(value: any): boolean {
  return value && typeof value.id === 'string' && typeof value.total === 'number';
}

function sumTotals(items: unknown[]): number {
  return items.filter(isOrder).reduce((sum, order) => sum + order.total, 0);
}
