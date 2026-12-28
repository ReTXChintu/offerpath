function createReceiver(show) {
  const lastShown = new Map();

  function receive(msg) {
    const last = lastShown.get(msg.conversationId) || 0;
    if (msg.seq === last) return; // a duplicate
    lastShown.set(msg.conversationId, msg.seq);
    show(msg);
  }

  return { receive };
}
