// A node is { val, left, right }; a missing child is null.
function levelOrder(root) {
  const levels = [];
  const queue = root ? [[root, 0]] : [];
  while (queue.length) {
    const [node, depth] = queue.shift();
    if (!levels[depth]) levels[depth] = [];
    levels[depth].push(node.val);
    if (node.left) queue.push([node.left, depth + 1]);
    if (node.right) queue.push([node.right, depth + 1]);
  }
  return levels;
}
