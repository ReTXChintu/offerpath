class NotFoundError {}

function findUser(users, id) {
  const user = users.find((u) => u.id === id);
  if (!user) throw `user ${id} not found`;
  return user;
}

function loadProfile(users, id) {
  const user = findUser(users, id);
  return { id: user.id, name: user.name };
}
