// A node is { val, left, right }; a missing child is null.
function isValidBST(root) {
  if (!root) return true;
  const all = (node, ok) => !node || (ok(node.val) && all(node.left, ok) && all(node.right, ok));
  if (!all(root.left, (v) => v < root.val)) return false;
  if (!all(root.right, (v) => v > root.val)) return false;
  return isValidBST(root.left) && isValidBST(root.right);
}
