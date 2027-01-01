const PER = 1_000_000;

function costOf(price, input, output) {
  return price ? (input * price.input + output * price.output) / PER : null;
}

export function monitored(llm, { log, prices, feature }) {
  return {
    async chat(request) {
      const start = Date.now();
      const record = (fields) => {
        try {
          log({ feature, promptVersion: request.promptVersion, ms: Date.now() - start, ...fields });
        } catch (error) {
          console.error('A call could not be logged:', error.message);
        }
      };

      let reply;
      try {
        reply = await llm.chat(request);
      } catch (error) {
        const outcome = error.status ? `status ${error.status}` : 'no_answer';
        record({ model: request.model, input: 0, output: 0, cost: 0, outcome });
        throw error;
      }
      const { model, usage, finish } = reply;
      const { input, output } = usage;
      const outcome = finish === 'length' ? 'cut_off' : 'ok';
      record({ model, input, output, cost: costOf(prices[model], input, output), outcome });
      return reply;
    },
  };
}

export function summarize(records) {
  const calls = records.length;
  if (calls === 0) return { calls: 0, errorRate: 0, p95: 0, cost: 0 };
  const errors = records.filter((r) => !['ok', 'cut_off'].includes(r.outcome)).length;
  const times = records.map((r) => r.ms).sort((a, b) => a - b);
  return {
    calls,
    errorRate: errors / calls,
    p95: times[Math.ceil(0.95 * calls) - 1],
    cost: records.reduce((sum, r) => sum + (r.cost ?? 0), 0),
  };
}
