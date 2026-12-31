export async function syncSchedules(queue, schedules) {
  for (const schedule of schedules) {
    await queue.upsertJobScheduler(
      schedule.id,
      { pattern: schedule.pattern, tz: 'Asia/Kolkata' },
      { name: schedule.id, data: schedule.data, opts: { attempts: 3 } },
    );
  }

  const wanted = new Set(schedules.map((schedule) => schedule.id));
  for (const scheduler of await queue.getJobSchedulers()) {
    if (!wanted.has(scheduler.key)) await queue.removeJobScheduler(scheduler.key);
  }
}
