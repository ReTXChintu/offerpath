export function createFiles({ memberships, files }) {
  async function open(userId, fileId) {
    const [teams, file] = await Promise.all([memberships.teamsOf(userId), files.get(fileId)]);
    return file && teams.includes(file.teamId) ? file : null;
  }

  return {
    open,
    async list(userId) {
      const teams = await memberships.teamsOf(userId);
      return (await files.all()).filter((file) => teams.includes(file.teamId));
    },
    async move(userId, fileId, teamId) {
      const file = await open(userId, fileId);
      const teams = await memberships.teamsOf(userId);
      if (!file || !teams.includes(teamId)) return false;
      await files.setTeam(file.id, teamId);
      return true;
    },
  };
}
