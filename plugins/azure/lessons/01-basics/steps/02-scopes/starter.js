export function isInScope(scope, resourceId) {
  return resourceId.startsWith(scope);
}

export function resourceGroupOf(resourceId) {
  return resourceId.split('/')[4];
}
