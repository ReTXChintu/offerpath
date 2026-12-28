// A node is { val, left, right }; a missing child is null.
function rightSideView(root) {
  const view = [];
  const queue = root ? [[root, 0]] : [];
  while (queue.length) {
    const [node, depth] = queue.shift();
    view[depth] = node.val;
    if (node.left) queue.push([node.left, depth + 1]);
    if (node.right) queue.push([node.right, depth + 1]);
  }
  return view;
}
