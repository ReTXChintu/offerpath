const ROLES = ['admin', 'editor', 'viewer'];

type Role = string;

function isRole(value: string): boolean {
  return ROLES.includes(value);
}
