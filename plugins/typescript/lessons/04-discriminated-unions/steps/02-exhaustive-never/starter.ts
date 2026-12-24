type Status = 'draft' | 'published' | 'archived';

function statusLabel(status: Status): string {
  switch (status) {
    case 'draft':
      return 'Draft';
    case 'published':
      return 'Live';
    case 'archived':
      return 'Archived';
    default:
      return 'Unknown';
  }
}
