function worstStretch(spent, days) {
  if (spent.length <= days) return spent.reduce((a, b) => a + b, 0);
  let best = -Infinity;
  for (let i = 0; i + days <= spent.length; i++) {
    let total = 0;
    for (let j = i; j < i + days; j++) total += spent[j];
    best = Math.max(best, total);
  }
  return best;
}
