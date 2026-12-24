interface User {
  id: number;
  name: string;
}

// Replace these two placeholders.
type Admin = any;
type AuditedUser = any;

function canDelete(admin: Admin): boolean {
  return false;
}
