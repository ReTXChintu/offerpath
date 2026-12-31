export function roleAssignments(scope) {
  return [
    { role: 'Contributor', scope: scope.group },
  ];
}
