export async function startExport(flowProducer, exportId, months) {
  const flow = await flowProducer.add({
    name: 'combine',
    queueName: 'exports',
    data: { exportId },
  });
  return flow.job.id;
}

export async function buildMonth(job, countOrders) {
  return countOrders(job.data.month);
}

export async function combine(job) {
  return { months: [], total: 0 };
}
