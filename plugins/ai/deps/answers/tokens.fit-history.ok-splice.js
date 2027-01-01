export const fitHistory = (messages, { window, reply, count }) => {
  const list = [...messages]; const size = () => list.reduce((n, m) => n + count(m.content), 0);
  while (size() > window - reply) {
    if (list.length <= 2) { const e = new Error('too long'); e.code = 'TOO_LONG'; throw e; }
    do list.splice(1, 1); while (list.length > 2 && list[1].role !== 'user');
  }
  return list;
};
