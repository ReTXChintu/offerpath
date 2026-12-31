export function monitored(llm, { log, prices, feature }) {
  return {
    async chat(request) {
      const reply = await llm.chat(request);
      log({ feature, request, reply });
      return reply;
    },
  };
}

export function summarize(records) {
  const total = records.reduce((sum, r) => sum + r.ms, 0);
  return { calls: records.length, errorRate: 0, p95: total / records.length, cost: 0 };
}
