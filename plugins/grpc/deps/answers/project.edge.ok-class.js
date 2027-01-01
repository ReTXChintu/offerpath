import grpc from '@grpc/grpc-js';

class Tracker {
  constructor(tracking, orderId, after, send, onOver) {
    Object.assign(this, { tracking, orderId, last: after ?? 0, send, onOver, stopped: false });
    this.start();
  }
  start() {
    this.stream = this.tracking.track({ orderId: this.orderId, after: this.last });
    this.stream.on('data', (update) => {
      if (this.stopped) return;
      this.last = update.version;
      this.send({ type: 'update', orderId: this.orderId, version: update.version, status: update.status, lat: update.lat, lng: update.lng });
    });
    this.stream.on('end', () => {});
    this.stream.on('error', (error) => {
      if (this.stopped) return;
      if (error.code === grpc.status.UNAVAILABLE) {
        this.retry = setTimeout(() => this.start(), 1000);
        return;
      }
      this.stopped = true;
      this.onOver();
      this.send({ type: 'error', orderId: this.orderId, error: grpc.status[error.code] });
    });
    this.stream.on('status', ({ code }) => {
      if (code !== grpc.status.OK || this.stopped) return;
      this.stopped = true;
      this.onOver();
      this.send({ type: 'done', orderId: this.orderId });
    });
  }
  stop() {
    this.stopped = true;
    clearTimeout(this.retry);
    this.stream.cancel();
  }
}

export function createEdge({ tracking, mayTrack }) {
  return {
    connect(ws, user) {
      const active = {};
      const send = (message) => ws.send(JSON.stringify(message));
      const stop = (id) => {
        active[id]?.stop();
        delete active[id];
      };
      ws.on('message', (raw) => {
        const { type, orderId, after } = JSON.parse(raw);
        if (type === 'untrack') return stop(orderId);
        if (!mayTrack(user, orderId)) return send({ type: 'error', orderId, error: 'FORBIDDEN' });
        active[orderId] ??= new Tracker(tracking, orderId, after, send, () => delete active[orderId]);
      });
      ws.on('close', () => Object.keys(active).forEach(stop));
    },
  };
}
