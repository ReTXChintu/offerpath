// A node is { val, left, right }; a missing child is null.
function isValidBST(root, low = -Infinity, high = Infinity) {
  if (!root) return true;
  if (root.val <= low || root.val >= high) return false; // outside the range its ancestors allow
  return isValidBST(root.left, low, root.val) && isValidBST(root.right, root.val, high);
}
