import { status } from '@grpc/grpc-js';

export function createHealth() {
  const statuses = new Map([['', 'SERVING']]);
  const watchers = new Map();

  function set(service, value) {
    statuses.set(service, value);
    for (const call of watchers.get(service) ?? []) call.write({ status: value });
  }

  const handlers = {
    Check(call, callback) {
      const value = statuses.get(call.request.service);
      if (value) callback(null, { status: value });
      else callback({ code: status.NOT_FOUND, details: 'Unknown service.' });
    },

    Watch(call) {
      const { service } = call.request;
      if (!watchers.has(service)) watchers.set(service, new Set());
      watchers.get(service).add(call);
      call.on('cancelled', () => {
        watchers.get(service)?.delete(call);
        if (watchers.get(service)?.size === 0) watchers.delete(service);
      });
      call.write({ status: statuses.get(service) ?? 'SERVICE_UNKNOWN' });
    },
  };

  return { handlers, set };
}

export async function shutdown({ server, health, drainMs, graceMs }) {
  health.set('', 'NOT_SERVING');
  await new Promise((resolve) => setTimeout(resolve, drainMs));

  const over = new Promise((resolve) => server.tryShutdown(resolve));
  const timer = setTimeout(() => server.forceShutdown(), graceMs);
  await over;
  clearTimeout(timer);
}
