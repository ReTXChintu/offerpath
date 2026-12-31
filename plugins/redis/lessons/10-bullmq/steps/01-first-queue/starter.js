import { Worker } from 'bullmq';

export async function enqueueWelcome(queue, user) {
  const job = await queue.add('welcome', user);
  return job.id;
}

export function startMailWorker(connection, { findUser, sendMail }) {
  return new Worker(
    'mails',
    async (job) => {
      const user = job.data;
      sendMail({ to: user.email, name: user.name });
    },
    { connection },
  );
}
