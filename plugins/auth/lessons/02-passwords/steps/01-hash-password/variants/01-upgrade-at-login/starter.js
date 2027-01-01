export async function checkAndUpgrade(user, password, { current, legacy, save }) {
  await save(user.id, await current.hash(password));
  return legacy.verify(password, user.passwordHash);
}
