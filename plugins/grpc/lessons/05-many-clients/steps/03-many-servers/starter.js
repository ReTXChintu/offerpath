export function createNode(bus) {
  const rooms = new Map();

  function connect(ws) {
    ws.on('message', (raw) => {
      const { type, room, text } = JSON.parse(raw);
      if (type === 'join') {
        if (!rooms.has(room)) rooms.set(room, new Set());
        rooms.get(room).add(ws);
        ws.send(JSON.stringify({ type: 'joined', room }));
      }
      if (type === 'leave') rooms.get(room).delete(ws);
      if (type === 'say') {
        // Only the people on this server hear it.
        for (const other of rooms.get(room)) other.send(JSON.stringify({ type: 'said', room, text }));
      }
    });
  }

  return { connect };
}
