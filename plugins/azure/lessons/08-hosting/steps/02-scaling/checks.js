export default async function check(ctx, t) {
  const mod = await ctx.load(['nextReplicas']);
  if (!mod) return;
  const rule = { min: 0, max: 30, messagesPerReplica: 20 };
  const next = (state, r = rule) => mod.nextReplicas({ ...r }, { messages: 0, current: 0, quietSeconds: 0, ...state });
  const climb = (messages, r = rule, from = 0) => {
    const steps = [from];
    for (let i = 0; i < 7; i++) steps.push(next({ messages, current: steps.at(-1) }, r));
    return steps;
  };
  t.equal(next({ messages: 41, current: 2 }), 3, '41 messages at 20 each want 3 replicas', undefined);
  t.equal(next({ messages: 1, current: 0 }), 1, 'One message wakes the app up');
  t.equal(climb(500).slice(0, 7), [0, 1, 4, 8, 16, 25, 25], '500 messages: 0, 1, 4, 8, 16, 25, and there it stays', `It went ${climb(500).slice(0, 7).join(', ')}.`);
  t.equal(climb(10_000).at(-1), 30, 'Never more than the maximum');
  t.equal([next({ messages: 20, current: 10, quietSeconds: 60 }), next({ messages: 20, current: 10, quietSeconds: 300 })], [10, 1], 'Going down waits for 300 quiet seconds, and then goes all the way');
  t.equal([next({ current: 1, quietSeconds: 299 }), next({ current: 1, quietSeconds: 301 })], [1, 0], 'The same for the last step to zero');
  const warm = { min: 2, max: 5, messagesPerReplica: 20 };
  t.equal([next({ current: 5, quietSeconds: 900 }, warm), next({ current: 0 }, warm), next({ messages: 900, current: 4 }, warm)], [2, 2, 5], 'The minimum holds, also when nothing is running yet, and so does the maximum');
  t.equal(next({ messages: 60, current: 3 }), 3, 'Nothing changes when the number is right');
}
