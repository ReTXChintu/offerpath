function worstStretch(spent, days) {
  let total = 0;
  let best = -Infinity;
  for (let i = 0; i < spent.length; i++) {
    total += spent[i];
    if (i >= days) total -= spent[i - days];
    if (i >= days - 1) best = Math.max(best, total);
  }
  return best === -Infinity ? total : best;
}
