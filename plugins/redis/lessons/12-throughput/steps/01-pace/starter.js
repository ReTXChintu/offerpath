import { Worker } from 'bullmq';

export async function addImage(queue, imageId, { urgent = false } = {}) {
  await queue.add('make', { imageId }, urgent ? { priority: 1 } : {});
}

export function startThumbnailWorker(connection, makeThumbnail) {
  return new Worker(
    'thumbnails',
    async (job) => {
      await makeThumbnail(job.data.imageId);
    },
    { connection },
  );
}
