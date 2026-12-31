import { setImmediate as nextRound } from 'node:timers/promises';

export async function resizeAlbum(job, resize) {
  let made = 0;
  for (const image of job.data.images) {
    resize(image);
    made++;
    void job.updateProgress(made);
    // Lets the timer that renews the job's lock run, and its message go out.
    await nextRound();
  }
  return made;
}
