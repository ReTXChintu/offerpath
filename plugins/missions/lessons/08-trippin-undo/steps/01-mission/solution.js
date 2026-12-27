function createHistory(first) {
  let current = first;
  let past = [];
  let future = [];
  return {
    now: () => current,
    change(next) {
      past.push(current);
      if (past.length > 100) past.shift();
      current = next;
      future = [];
    },
    undo() {
      if (past.length) {
        future.push(current);
        current = past.pop();
      }
      return current;
    },
    redo() {
      if (future.length) {
        past.push(current);
        current = future.pop();
      }
      return current;
    },
  };
}
