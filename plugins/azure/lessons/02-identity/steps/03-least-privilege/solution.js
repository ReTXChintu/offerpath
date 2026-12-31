export function roleAssignments(scope) {
  return [
    { role: 'Storage Queue Data Message Processor', scope: scope.queue('jobs') },
    { role: 'Storage Blob Data Reader', scope: scope.container('uploads') },
    { role: 'Storage Blob Data Contributor', scope: scope.container('results') },
  ];
}
