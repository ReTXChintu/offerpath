function envelope({ dailyUsers, actionsPerUser, bytesPerAction, peakFactor }) {
  const perDay = dailyUsers * actionsPerUser;
  const perSecond = perDay / 86_400;
  const bytesPerDay = perDay * bytesPerAction;
  return {
    perSecond,
    peakPerSecond: perSecond * peakFactor,
    bytesPerDay,
    bytesPerYear: bytesPerDay * 365,
  };
}

function serversNeeded(peakPerSecond, perServer, headroom = 0.7) {
  const usable = perServer * headroom;
  return Math.max(1, Math.ceil(peakPerSecond / usable));
}
