type User = {
  id: number;
  name: string;
  email: string;
  role: 'admin' | 'member';
};

type UserPatch = User;

function updateUser(user: User, patch: UserPatch): User {
  Object.assign(user, patch);
  return user;
}
