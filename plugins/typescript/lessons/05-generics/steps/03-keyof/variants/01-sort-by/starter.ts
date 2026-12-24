function sortBy<T>(items: T[], key: string): T[] {
  return items.sort((a, b) => ((a as any)[key] < (b as any)[key] ? -1 : 1));
}
