function findById(items: { id: number }[], id: number): { id: number } | undefined {
  return items.find((item) => item.id === id);
}
