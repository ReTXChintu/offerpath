// A node is { val, next }. Both lists are sorted.
function mergeTwo(a, b) {
  const dummy = { val: 0, next: null }; // saves the "is it the first node?" case
  let tail = dummy;
  while (a && b) {
    if (a.val <= b.val) {
      tail.next = a;
      a = a.next;
    } else {
      tail.next = b;
      b = b.next;
    }
    tail = tail.next;
  }
  tail.next = a ?? b; // the rest is already sorted
  return dummy.next;
}
