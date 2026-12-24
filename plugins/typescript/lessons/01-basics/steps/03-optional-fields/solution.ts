type User = {
  readonly id: number;
  name: string;
  email?: string;
};

function contactLine(user: User): string {
  if (user.email === undefined) return `${user.name} (no email)`;
  return `${user.name} <${user.email.toLowerCase()}>`;
}
