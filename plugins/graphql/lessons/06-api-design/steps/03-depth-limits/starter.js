// selectionSet = { selections: [ { kind: 'Field', name: { value: 'users' }, selectionSet: {...} }, ... ] }
function depthOf(selectionSet) {
  if (!selectionSet) return 0;
  // TODO: return the maximum depth of the selections
  //   Field          -> 1 + depthOf(field.selectionSet)
  //   InlineFragment -> depthOf(fragment.selectionSet)   (no extra level)
  return 0;
}
