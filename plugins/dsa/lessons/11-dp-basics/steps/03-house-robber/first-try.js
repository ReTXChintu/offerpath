function rob(houses, i = 0) {
  if (i >= houses.length) return 0;
  // Rob house i and skip the next one, or skip house i.
  return Math.max(houses[i] + rob(houses, i + 2), rob(houses, i + 1));
}
