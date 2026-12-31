export function createFiles({ memberships, files }) {
  return {
    async list(userId) {
      return files.all();
    },
    async open(userId, fileId) {
      const teams = await memberships.teamsOf(userId);
      return teams.length ? files.get(fileId) : null;
    },
    async move(userId, fileId, teamId) {
      const teams = await memberships.teamsOf(userId);
      if (!teams.includes(teamId)) return false;
      await files.setTeam(fileId, teamId);
      return true;
    },
  };
}
