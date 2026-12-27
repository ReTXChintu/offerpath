function createHistory(first) {
  let all = [first];
  let at = 0;
  return {
    now: () => all[at],
    change(next) { all = all.slice(0, at + 1); all.push(next); at++; },
    undo() { if (at > 0) at--; return all[at]; },
    redo() { if (at < all.length - 1) at++; return all[at]; },
  };
}
