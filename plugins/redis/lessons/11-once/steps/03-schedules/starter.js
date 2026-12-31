export async function syncSchedules(queue, schedules) {
  for (const schedule of schedules) {
    await queue.upsertJobScheduler(
      `${schedule.id}-${Date.now()}`,
      { pattern: schedule.pattern },
      { name: schedule.id, data: schedule.data },
    );
  }
}
