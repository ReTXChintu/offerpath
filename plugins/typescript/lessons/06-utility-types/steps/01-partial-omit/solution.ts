type User = {
  id: number;
  name: string;
  email: string;
  role: 'admin' | 'member';
};

type UserPatch = Partial<Omit<User, 'id'>>;

function updateUser(user: User, patch: UserPatch): User {
  return { ...user, ...patch };
}
