function pluck<T>(items: T[], key: string): unknown[] {
  return items.map((item) => (item as any)[key]);
}
