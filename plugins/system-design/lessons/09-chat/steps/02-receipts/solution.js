const ORDER = ['sent', 'delivered', 'read'];

function createStatus(recipients) {
  const rank = new Map(recipients.map((id) => [id, 0]));

  function mark(userId, next) {
    if (!rank.has(userId)) return;
    const r = ORDER.indexOf(next);
    if (r > rank.get(userId)) rank.set(userId, r);
  }

  function overall() {
    return ORDER[Math.min(...rank.values())];
  }

  return { mark, overall };
}
