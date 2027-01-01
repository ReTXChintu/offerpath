export function createRooms({ mayJoin }) {
  let members = [];
  const tell = (ws, message) => ws.send(JSON.stringify(message));
  const others = (room, ws) => members.filter((m) => m.room === room && m.ws !== ws);
  const isIn = (room, ws) => members.some((m) => m.room === room && m.ws === ws);

  return {
    names: () => [...new Set(members.map((m) => m.room))],
    connect(ws, user) {
      const leave = (room) => {
        if (!isIn(room, ws)) return;
        members = members.filter((m) => m.room !== room || m.ws !== ws);
        others(room, ws).forEach((m) => tell(m.ws, { type: 'left', room, user }));
      };
      ws.on('message', (raw) => {
        const { type, room, text } = JSON.parse(raw);
        switch (type) {
          case 'join':
            if (!mayJoin(user, room)) return tell(ws, { type: 'error', error: 'FORBIDDEN', room });
            if (!isIn(room, ws)) members.push({ room, ws });
            return tell(ws, { type: 'joined', room });
          case 'leave':
            return leave(room);
          case 'say':
            if (!isIn(room, ws)) return tell(ws, { type: 'error', error: 'NOT_IN_ROOM', room });
            return others(room, ws).forEach((m) => tell(m.ws, { type: 'said', room, user, text }));
        }
      });
      ws.on('close', () => members.filter((m) => m.ws === ws).forEach((m) => leave(m.room)));
    },
  };
}
