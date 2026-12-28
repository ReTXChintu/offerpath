// A node is { val, next }.
function hasCycle(head) {
  const seen = [];
  for (let node = head; node; node = node.next) {
    if (seen.includes(node)) return true;
    seen.push(node);
  }
  return false;
}
