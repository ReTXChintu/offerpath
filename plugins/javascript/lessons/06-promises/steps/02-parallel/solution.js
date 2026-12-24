async function loadUsers(ids, fetchUser) {
  return Promise.all(ids.map((id) => fetchUser(id)));
}
