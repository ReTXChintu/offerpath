import { Worker } from 'bullmq';

export async function addImage(queue, imageId, { urgent = false } = {}) {
  // Jobs without a priority come first, so the normal ones get the number.
  await queue.add('make', { imageId }, urgent ? {} : { priority: 10 });
}

export function startThumbnailWorker(connection, makeThumbnail) {
  return new Worker(
    'thumbnails',
    async (job) => {
      await makeThumbnail(job.data.imageId);
    },
    { connection, concurrency: 5, limiter: { max: 20, duration: 1000 } },
  );
}
