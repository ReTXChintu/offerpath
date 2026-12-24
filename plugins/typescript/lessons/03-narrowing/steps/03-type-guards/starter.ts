interface User {
  id: number;
  name: string;
}

function isUser(value: any): boolean {
  return value && typeof value.id === 'number' && typeof value.name === 'string';
}

function names(items: unknown[]): string[] {
  return items.filter(isUser).map((user) => user.name);
}
