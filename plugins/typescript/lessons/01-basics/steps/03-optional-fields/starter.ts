type User = {
  id: number;
  name: string;
  email?: string;
};

function contactLine(user: User): string {
  return user.name + ' <' + user.email.toLowerCase() + '>';
}
