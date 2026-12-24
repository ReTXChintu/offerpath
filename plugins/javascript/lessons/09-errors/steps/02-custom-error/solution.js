class NotFoundError extends Error {
  constructor(resource, id) {
    super(`${resource} ${id} not found`);
    this.name = 'NotFoundError';
    this.status = 404;
    this.resource = resource;
    this.id = id;
  }
}

function findUser(users, id) {
  const user = users.find((u) => u.id === id);
  if (!user) throw new NotFoundError('user', id);
  return user;
}

function loadProfile(users, id) {
  try {
    const user = findUser(users, id);
    return { id: user.id, name: user.name };
  } catch (err) {
    throw new Error(`Could not load profile ${id}`, { cause: err });
  }
}
