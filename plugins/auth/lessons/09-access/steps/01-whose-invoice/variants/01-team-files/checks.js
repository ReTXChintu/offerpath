export default async function check(ctx, t) {
  const mod = await ctx.load(['createFiles']);
  if (!mod) return;
  const teams = { asha: ['design', 'web'], ravi: ['web'], meera: [] };
  const rows = [
    { id: 'f1', teamId: 'design', name: 'logo.svg' },
    { id: 'f2', teamId: 'web', name: 'index.html' },
    { id: 'f3', teamId: 'finance', name: 'salaries.xlsx' },
  ];
  const api = mod.createFiles({
    memberships: { teamsOf: async (id) => teams[id] ?? [] },
    files: {
      all: async () => structuredClone(rows),
      get: async (id) => structuredClone(rows.find((r) => r.id === id) ?? null),
      setTeam: async (id, teamId) => {
        const row = rows.find((r) => r.id === id);
        if (!row) throw new Error('no such file');
        row.teamId = teamId;
      },
    },
  });
  const ids = async (user) => (await api.list(user)).map((f) => f.id);
  t.equal([await ids('asha'), await ids('ravi'), await ids('meera')], [['f1', 'f2'], ['f2'], []], 'The list has the files of the user’s teams');
  t.equal((await api.open('ravi', 'f2'))?.name, 'index.html', 'A member can open a file of the team');
  t.equal([await api.open('ravi', 'f3'), await api.open('ravi', 'nope'), await api.open('meera', 'f1')], [null, null, null], 'Another team’s file is as if it weren’t there', 'Being in some team is not being in this team.');
  t.equal(await api.move('ravi', 'f3', 'web'), false, 'Nobody can pull a foreign file into their own team', 'Ravi moved the salaries into his team, and then he could read them.');
  t.equal(rows[2].teamId, 'finance', 'It stayed where it was');
  t.equal([await api.move('ravi', 'f2', 'design'), await api.move('ravi', 'nope', 'web')], [false, false], 'Not into a team the user isn’t in, and not a file that doesn’t exist');
  t.equal([await api.move('asha', 'f2', 'design'), rows[1].teamId], [true, 'design'], 'A member of both teams can move it');
}
