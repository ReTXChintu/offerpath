function rob(houses) {
  let take = 0; // best total if we robbed the last house we looked at
  let skip = 0; // best total if we did not
  for (const money of houses) {
    [take, skip] = [skip + money, Math.max(take, skip)];
  }
  return Math.max(take, skip);
}
