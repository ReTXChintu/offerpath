`ChatRoom` connects to its room once. When the parent gives it another `room`, it goes on listening to the old one.

- Connect with `connect(room, onMessage)` at the start and for every new `room`.
- There is never more than one open connection: the old one is closed before the new one is opened. After the component is gone, none is open.
- The messages of the old room are cleared when the room changes.

`socket.ts` is given.
