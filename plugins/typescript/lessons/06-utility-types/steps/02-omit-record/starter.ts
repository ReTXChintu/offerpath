type Role = 'admin' | 'member' | 'guest';

type User = {
  id: number;
  name: string;
  role: Role;
  passwordHash: string;
};

type PublicUser = User;

function toPublic(user: User): PublicUser {
  return user;
}

function countByRole(users: User[]): Record<Role, number> {
  const counts: Record<string, number> = {};
  for (const user of users) counts[user.role] = (counts[user.role] ?? 0) + 1;
  return counts;
}
