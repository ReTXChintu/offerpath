// selectionSet = { selections: [ { kind: 'Field', name: { value: 'users' }, selectionSet: {...} }, ... ] }
function depthOf(selectionSet) {
  if (!selectionSet) return 0;
  let max = 0;
  for (const selection of selectionSet.selections) {
    const depth = selection.kind === 'Field'
      ? 1 + depthOf(selection.selectionSet)
      : depthOf(selection.selectionSet); // InlineFragment: no extra level
    max = Math.max(max, depth);
  }
  return max;
}
