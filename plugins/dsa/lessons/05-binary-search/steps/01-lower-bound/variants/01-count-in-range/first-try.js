function countInRange(sorted, low, high) {
  return sorted.filter((x) => x >= low && x <= high).length;
}
