async function runPipeline(videoId, stages, progress) {
  const done = new Set(await progress.done(videoId));
  const ran = [];
  for (const stage of stages) {
    if (done.has(stage.name)) continue; // finished on an earlier try
    try {
      await stage.run(videoId);
    } catch (err) {
      return { ok: false, failedAt: stage.name, ran };
    }
    await progress.mark(videoId, stage.name);
    ran.push(stage.name);
  }
  return { ok: true, ran };
}
