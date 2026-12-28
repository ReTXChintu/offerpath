// A node is { val, next }. The last node's next is null.
function reverseList(head) {
  const nodes = [];
  for (let node = head; node; node = node.next) nodes.unshift(node);
  for (let i = 0; i < nodes.length; i++) nodes[i].next = nodes[i + 1] ?? null;
  return nodes[0] ?? null;
}
