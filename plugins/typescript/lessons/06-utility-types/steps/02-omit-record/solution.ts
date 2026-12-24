type Role = 'admin' | 'member' | 'guest';

type User = {
  id: number;
  name: string;
  role: Role;
  passwordHash: string;
};

type PublicUser = Omit<User, 'passwordHash'>;

function toPublic(user: User): PublicUser {
  const { passwordHash, ...rest } = user;
  return rest;
}

function countByRole(users: User[]): Record<Role, number> {
  const counts: Record<Role, number> = { admin: 0, member: 0, guest: 0 };
  for (const user of users) counts[user.role] += 1;
  return counts;
}
