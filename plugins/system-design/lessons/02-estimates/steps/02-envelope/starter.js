function envelope({ dailyUsers, actionsPerUser, bytesPerAction, peakFactor }) {
  const perDay = dailyUsers * actionsPerUser;
  const perSecond = perDay / 3_600;
  return {
    perSecond,
    peakPerSecond: perSecond,
    bytesPerDay: perDay * bytesPerAction,
    bytesPerYear: perDay * bytesPerAction * 12,
  };
}

function serversNeeded(peakPerSecond, perServer, headroom = 0.7) {
  return Math.round(peakPerSecond / perServer);
}
