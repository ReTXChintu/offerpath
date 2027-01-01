const JOBS = [
  { id: 1, company: 'Orbit', title: 'Frontend Engineer' },
  { id: 2, company: 'Lumen', title: 'Tech Lead' },
];

export default async function check(ctx, t) {
  const { JobList } = await ctx.load('JobList');
  const view = await ctx.render(JobList, { props: { jobs: null } });
  const seen = () => ['.error', '.loading', '.empty', 'ul'].filter((s) => view.el(s));
  t.equal(seen(), ['.loading'], 'While jobs is null there is only Loading…');
  await view.set({ jobs: [] });
  t.equal(seen(), ['.empty'], 'An empty list shows only No jobs yet');
  await view.set({ jobs: JOBS });
  t.equal(seen(), ['ul'], 'With jobs there is only the list');
  t.equal(view.texts('li'), ['Orbit: Frontend Engineer', 'Lumen: Tech Lead'], 'One line per job');
  await view.set({ error: 'The server is asleep' });
  t.equal([seen(), view.text('.error')], [['.error'], 'The server is asleep'], 'An error is shown instead of the list');
  await view.set({ error: undefined });

  const open = () => {
    const panel = view.el('.notes');
    return Boolean(panel) && panel.style.display !== 'none';
  };
  t.ok(!open(), 'The notes are closed at first');
  await view.click('button');
  t.ok(open(), 'The button opens them');
  if (!open()) return;
  await view.type('.notes textarea', 'Which Vue version?');
  await view.click('button');
  t.ok(!open(), 'And closes them');
  await view.click('button');
  t.equal(view.el('.notes textarea')?.value, 'Which Vue version?', 'The typed text is still there', 'The text is gone: closing the panel destroyed the textarea.');
}
