async function runPipeline(videoId, stages, progress) {
  const ran = [];
  for (const stage of stages) {
    try {
      await stage.run(videoId);
      ran.push(stage.name);
    } catch (err) {
      // keep going with the next stage
    }
  }
  return { ok: true, ran };
}
