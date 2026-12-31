const parts = (id) => id.split('/').filter(Boolean);

export function isInScope(scope, resourceId) {
  const id = parts(resourceId.toLowerCase());
  return parts(scope.toLowerCase()).every((part, i) => part === id[i]);
}

export function resourceGroupOf(resourceId) {
  const list = parts(resourceId);
  const at = list.findIndex((part) => part.toLowerCase() === 'resourcegroups');
  return list[at + 1] && at >= 0 ? list[at + 1] : null;
}
