// A node is { val, next }. The last node's next is null.
function reverseList(head) {
  let prev = null;
  let node = head;
  while (node) {
    const next = node.next; // save it before we overwrite it
    node.next = prev;
    prev = node;
    node = next;
  }
  return prev;
}
