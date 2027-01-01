export function createRooms({ mayJoin }) {
  const rooms = new Map();

  const send = (ws, message) => ws.send(JSON.stringify(message));

  function connect(ws, user) {
    ws.on('message', (raw) => {
      const { type, room, text } = JSON.parse(raw);
      if (type === 'join') {
        if (!rooms.has(room)) rooms.set(room, new Set());
        rooms.get(room).add(ws);
        send(ws, { type: 'joined', room });
      }
      if (type === 'leave') rooms.get(room).delete(ws);
      if (type === 'say') {
        for (const other of rooms.get(room)) send(other, { type: 'said', room, user, text });
      }
    });
  }

  return { connect, names: () => [...rooms.keys()] };
}
