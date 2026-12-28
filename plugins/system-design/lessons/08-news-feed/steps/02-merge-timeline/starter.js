function mergeTimeline(inbox, celebrityLists, limit) {
  const all = inbox.concat(...celebrityLists);
  return all.slice(0, limit);
}
