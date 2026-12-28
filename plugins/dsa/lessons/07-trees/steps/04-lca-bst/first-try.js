// A node is { val, left, right }. p and q are values in the tree.
function lcaBst(root, p, q) {
  const pathTo = (node, target, path) => {
    if (!node) return false;
    path.push(node.val);
    if (node.val === target) return true;
    if (pathTo(node.left, target, path) || pathTo(node.right, target, path)) return true;
    path.pop();
    return false;
  };
  const a = [];
  const b = [];
  pathTo(root, p, a);
  pathTo(root, q, b);
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return a[i - 1];
}
