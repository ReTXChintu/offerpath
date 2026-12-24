const ROLES = ['admin', 'editor', 'viewer'] as const;

type Role = (typeof ROLES)[number];

function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}
