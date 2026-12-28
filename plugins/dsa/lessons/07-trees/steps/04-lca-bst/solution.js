// A node is { val, left, right }. p and q are values in the tree.
function lcaBst(root, p, q) {
  let node = root;
  while (node) {
    if (p < node.val && q < node.val) node = node.left; // both on the left
    else if (p > node.val && q > node.val) node = node.right; // both on the right
    else return node.val; // they split here (or one of them is here)
  }
  return null;
}
