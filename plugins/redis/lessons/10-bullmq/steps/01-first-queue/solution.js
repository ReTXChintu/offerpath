import { Worker } from 'bullmq';

export async function enqueueWelcome(queue, user) {
  const job = await queue.add('welcome', { userId: user.id }, { removeOnComplete: 50 });
  return job.id;
}

export function startMailWorker(connection, { findUser, sendMail }) {
  return new Worker(
    'mails',
    async (job) => {
      const user = await findUser(job.data.userId);
      const { messageId } = await sendMail({ to: user.email, name: user.name });
      return { messageId };
    },
    { connection },
  );
}
