function createReceiver(show) {
  const chats = new Map(); // conversationId -> { next, waiting }

  function receive(msg) {
    let chat = chats.get(msg.conversationId);
    if (!chat) {
      chat = { next: 1, waiting: new Map() };
      chats.set(msg.conversationId, chat);
    }
    if (msg.seq < chat.next || chat.waiting.has(msg.seq)) return; // a duplicate
    chat.waiting.set(msg.seq, msg);
    while (chat.waiting.has(chat.next)) {
      const ready = chat.waiting.get(chat.next);
      chat.waiting.delete(chat.next);
      chat.next += 1;
      show(ready);
    }
  }

  return { receive };
}
