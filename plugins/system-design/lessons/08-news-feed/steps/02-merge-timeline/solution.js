function mergeTimeline(inbox, celebrityLists, limit) {
  const lists = [inbox, ...celebrityLists];
  const pos = lists.map(() => 0);
  const seen = new Set();
  const out = [];
  const newer = (a, b) => a.at > b.at || (a.at === b.at && a.id > b.id);

  while (out.length < limit) {
    let best = -1;
    for (let i = 0; i < lists.length; i++) {
      const head = lists[i][pos[i]];
      if (head && (best < 0 || newer(head, lists[best][pos[best]]))) best = i;
    }
    if (best < 0) break; // every list is used up
    const post = lists[best][pos[best]++];
    if (!seen.has(post.id)) {
      seen.add(post.id);
      out.push(post);
    }
  }
  return out;
}
