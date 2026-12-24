interface User {
  id: number;
  name: string;
}

interface Admin extends User {
  permissions: string[];
}

type Timestamps = {
  createdAt: Date;
  updatedAt: Date;
};

type AuditedUser = User & Timestamps;

function canDelete(admin: Admin): boolean {
  return admin.permissions.includes('delete');
}
