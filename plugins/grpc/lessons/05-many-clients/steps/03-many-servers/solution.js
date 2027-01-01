export function createNode(bus) {
  const rooms = new Map();

  function deliver(room, text) {
    const message = JSON.stringify({ type: 'said', room, text });
    for (const ws of rooms.get(room)?.people ?? []) ws.send(message);
  }

  function connect(ws) {
    const mine = new Set();

    async function join(room) {
      let entry = rooms.get(room);
      if (!entry) {
        entry = { people: new Set() };
        rooms.set(room, entry);
        entry.subscribed = bus.subscribe(`room:${room}`, (text) => deliver(room, text));
      }
      entry.people.add(ws);
      mine.add(room);
      await entry.subscribed;
      ws.send(JSON.stringify({ type: 'joined', room }));
    }

    async function leave(room) {
      if (!mine.delete(room)) return;
      const entry = rooms.get(room);
      entry.people.delete(ws);
      if (entry.people.size > 0) return;
      rooms.delete(room);
      await entry.subscribed;
      if (!rooms.has(room)) await bus.unsubscribe(`room:${room}`);
    }

    ws.on('close', () => [...mine].forEach(leave));
    ws.on('message', (raw) => {
      const { type, room, text } = JSON.parse(raw);
      if (type === 'join') join(room);
      if (type === 'leave') leave(room);
      if (type === 'say') bus.publish(`room:${room}`, text);
    });
  }

  return { connect };
}
