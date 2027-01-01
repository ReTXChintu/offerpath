export function createRooms({ mayJoin }) {
  const rooms = new Map();

  const send = (ws, message) => ws.send(JSON.stringify(message));

  function connect(ws, user) {
    const mine = new Set();

    function leave(room) {
      if (!mine.delete(room)) return;
      const people = rooms.get(room);
      people.delete(ws);
      if (people.size === 0) rooms.delete(room);
      for (const other of people) send(other, { type: 'left', room, user });
    }

    ws.on('close', () => [...mine].forEach(leave));
    ws.on('message', (raw) => {
      const { type, room, text } = JSON.parse(raw);
      if (type === 'join') {
        if (!mayJoin(user, room)) return send(ws, { type: 'error', error: 'FORBIDDEN', room });
        if (!rooms.has(room)) rooms.set(room, new Set());
        rooms.get(room).add(ws);
        mine.add(room);
        send(ws, { type: 'joined', room });
      }
      if (type === 'leave') leave(room);
      if (type === 'say') {
        if (!mine.has(room)) return send(ws, { type: 'error', error: 'NOT_IN_ROOM', room });
        for (const other of rooms.get(room)) {
          if (other !== ws) send(other, { type: 'said', room, user, text });
        }
      }
    });
  }

  return { connect, names: () => [...rooms.keys()] };
}
