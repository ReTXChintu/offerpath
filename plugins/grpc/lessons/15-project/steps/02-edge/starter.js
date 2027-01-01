import { status } from '@grpc/grpc-js';

export function createEdge({ tracking, mayTrack }) {
  function connect(ws, user) {
    const send = (message) => ws.send(JSON.stringify(message));

    ws.on('message', (raw) => {
      const { type, orderId, after = 0 } = JSON.parse(raw);
      if (type !== 'track') return;
      const call = tracking.Track({ orderId, after });
      call.on('data', (update) => send({ type: 'update', ...update }));
      // Who ends this stream when the browser leaves? And what if it breaks?
      call.on('error', () => {});
    });
  }

  return { connect };
}
