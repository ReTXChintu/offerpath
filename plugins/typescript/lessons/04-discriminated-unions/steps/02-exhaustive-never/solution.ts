type Status = 'draft' | 'published' | 'archived';

function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${String(value)}`);
}

function statusLabel(status: Status): string {
  switch (status) {
    case 'draft':
      return 'Draft';
    case 'published':
      return 'Live';
    case 'archived':
      return 'Archived';
    default:
      return assertNever(status);
  }
}
