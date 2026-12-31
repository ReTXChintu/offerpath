export async function checkAndUpgrade(user, password, { current, legacy, save }) {
  if (user.passwordHash.startsWith('scrypt$')) return current.verify(password, user.passwordHash);
  if (!(await legacy.verify(password, user.passwordHash))) return false;
  try {
    await save(user.id, await current.hash(password));
  } catch (error) {
    console.warn('Could not upgrade the password hash:', error.message);
  }
  return true;
}
