export async function startExport(flowProducer, exportId, months) {
  const flow = await flowProducer.add({
    name: 'combine',
    queueName: 'exports',
    data: { exportId },
    children: months.map((month) => ({
      name: 'month',
      queueName: 'export-months',
      data: { exportId, month },
      opts: { failParentOnFailure: true },
    })),
  });
  return flow.job.id;
}

export async function buildMonth(job, countOrders) {
  const { month } = job.data;
  return { month, orders: await countOrders(month) };
}

export async function combine(job) {
  const months = Object.values(await job.getChildrenValues());
  months.sort((a, b) => a.month.localeCompare(b.month));
  return { months, total: months.reduce((sum, { orders }) => sum + orders, 0) };
}
