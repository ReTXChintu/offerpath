function memoryProgress() {
  const rows = new Map();
  return {
    rows,
    done: async (id) => { await settle(1); return [...(rows.get(id) || [])]; },
    mark: async (id, name) => { await settle(1); rows.set(id, [...(rows.get(id) || []), name]); },
  };
}

export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['runPipeline']);
  if (!mod) return;
  const calls = [];
  let aiDown = true;
  const stages = [
    { name: 'renditions', run: async (id) => { await settle(5); calls.push(`renditions:${id}`); } },
    { name: 'ai-prepare', run: async (id) => { await settle(5); if (aiDown) throw new Error('AI service timeout'); calls.push(`ai-prepare:${id}`); } },
    { name: 'ready', run: async (id) => { calls.push(`ready:${id}`); } },
  ];
  const progress = memoryProgress();

  const first = await attemptAsync(() => mod.runPipeline('v1', stages, progress));
  if (first.error) return t.fail('runPipeline runs', `It threw: ${describeError(first.error)}`);
  eq(t, first.value, { ok: false, failedAt: 'ai-prepare', ran: ['renditions'] }, 'A failing stage stops the pipeline: { ok: false, failedAt, ran }', calls.includes('ready:v1') ? 'The video was marked ready although a stage before it failed. Stop at the first failure.' : undefined);
  eq(t, progress.rows.get('v1'), ['renditions'], 'Only the finished stage is marked done', 'Mark a stage right after it succeeds, and never mark one that failed.');

  aiDown = false;
  calls.length = 0;
  const second = await mod.runPipeline('v1', stages, progress);
  eq(t, calls, ['ai-prepare:v1', 'ready:v1'], 'The retry resumes at the failed stage and does not redo renditions', calls.includes('renditions:v1') ? 'Renditions ran again. Load the done stages first and skip them.' : undefined);
  eq(t, second, { ok: true, ran: ['ai-prepare', 'ready'] }, 'The retry resolves to { ok: true, ran }');
  eq(t, progress.rows.get('v1'), ['renditions', 'ai-prepare', 'ready'], 'All three stages are now marked done');

  calls.length = 0;
  eq(t, await mod.runPipeline('v1', stages, progress), { ok: true, ran: [] }, 'Running a finished video again does nothing');
  eq(t, calls, [], 'No stage ran for a finished video');
}
