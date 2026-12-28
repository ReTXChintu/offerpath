function createStatus(recipients) {
  const status = new Map(recipients.map((id) => [id, 'sent']));
  let latest = 'sent';

  function mark(userId, next) {
    status.set(userId, next);
    latest = next;
  }

  function overall() {
    return latest;
  }

  return { mark, overall };
}
