function shipWithinDays(weights, days) {
  const fits = (capacity) => {
    let needed = 1;
    let load = 0;
    for (const w of weights) {
      if (load + w > capacity) {
        needed++;
        load = 0;
      }
      load += w;
    }
    return needed <= days;
  };
  let capacity = Math.max(...weights);
  while (!fits(capacity)) capacity++;
  return capacity;
}
