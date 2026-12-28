// A node is { val, next }. Both lists are sorted.
function mergeTwo(a, b) {
  let head = a;
  while (b) {
    const node = b;
    b = b.next;
    if (!head || node.val < head.val) {
      node.next = head;
      head = node;
      continue;
    }
    let at = head;
    while (at.next && at.next.val <= node.val) at = at.next;
    node.next = at.next;
    at.next = node;
  }
  return head;
}
