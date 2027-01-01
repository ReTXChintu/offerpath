import { status } from '@grpc/grpc-js';

export function createHealth() {
  const statuses = new Map([['', 'SERVING']]);

  function set(service, value) {
    statuses.set(service, value);
  }

  const handlers = {
    Check(call, callback) {
      callback(null, { status: 'SERVING' });
    },

    Watch(call) {
      call.write({ status: 'SERVING' });
    },
  };

  return { handlers, set };
}

export async function shutdown({ server, health, drainMs, graceMs }) {
  // Everything that is running breaks off.
  server.forceShutdown();
}
