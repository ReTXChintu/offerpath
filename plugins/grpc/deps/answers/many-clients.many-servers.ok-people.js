export function createNode(bus) {
  const people = new Map(); // ws → its rooms
  const subscriptions = new Map();

  const inRoom = (room) => [...people].filter(([, rooms]) => rooms.has(room)).map(([ws]) => ws);

  function subscribe(room) {
    if (!subscriptions.has(room)) {
      subscriptions.set(
        room,
        bus.subscribe('room:' + room, (text) => {
          inRoom(room).forEach((ws) => ws.send(JSON.stringify({ type: 'said', room, text })));
        }),
      );
    }
    return subscriptions.get(room);
  }

  function maybeUnsubscribe(room) {
    if (inRoom(room).length || !subscriptions.has(room)) return;
    subscriptions.delete(room);
    bus.unsubscribe('room:' + room);
  }

  return {
    connect(ws) {
      people.set(ws, new Set());
      ws.on('message', async (raw) => {
        const { type, room, text } = JSON.parse(raw);
        if (type === 'say') return bus.publish('room:' + room, text);
        if (type === 'leave') {
          people.get(ws).delete(room);
          return maybeUnsubscribe(room);
        }
        people.get(ws).add(room);
        await subscribe(room);
        ws.send(JSON.stringify({ type: 'joined', room }));
      });
      ws.on('close', () => {
        const rooms = people.get(ws);
        people.delete(ws);
        rooms.forEach(maybeUnsubscribe);
      });
    },
  };
}
