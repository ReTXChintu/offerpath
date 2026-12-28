// A node is { val, next }.
function hasCycle(head) {
  let slow = head;
  let fast = head;
  while (fast && fast.next) {
    slow = slow.next; // one step
    fast = fast.next.next; // two steps
    if (slow === fast) return true; // fast caught up: there is a loop
  }
  return false; // fast reached the end
}
