function pairSumSorted(sorted, target) {
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      if (sorted[i] + sorted[j] === target) return [i, j];
    }
  }
  return [];
}
