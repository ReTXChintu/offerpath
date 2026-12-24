import { within } from '@testing-library/react';

export const JOBS = [
  { id: 'j1', title: 'Frontend Developer', company: 'Acme', status: 'applied' },
  { id: 'j2', title: 'React Engineer', company: 'Globex', status: 'interview' },
  { id: 'j3', title: 'Full Stack Developer', company: 'Initech', status: 'offer' },
];

/** The job titles in one column, by its h2. */
export function column(screen, name) {
  const heading = screen.queryByRole('heading', { level: 2, name });
  const section = heading?.closest('section') ?? heading?.parentElement;
  if (!section) return null;
  return within(section)
    .queryAllByRole('listitem')
    .map((li) => li.textContent.replace(/\s*Move .*$/, '').trim());
}

export default async function check(ctx, t) {
  const { default: JobBoard } = await ctx.load();
  const { render, screen } = ctx.rtl;
  render(<JobBoard initialJobs={JOBS} />);
  const applied = column(screen, 'Applied');
  if (!applied || !column(screen, 'Interview') || !column(screen, 'Offer'))
    return t.fail('There are Applied, Interview and Offer columns', 'Render three sections, each with an h2: Applied, Interview, Offer.');
  t.equal(applied, ['Frontend Developer at Acme'], 'Applied lists its jobs');
  t.equal(column(screen, 'Interview'), ['React Engineer at Globex'], 'Interview lists its jobs');
  t.equal(column(screen, 'Offer'), ['Full Stack Developer at Initech'], 'Offer lists its jobs');
  t.ok(!screen.queryByRole('button', { name: 'Move Full Stack Developer' }), 'Jobs in Offer have no Move button');
  await ctx.user.click(screen.getByRole('button', { name: 'Move Frontend Developer' }));
  t.equal(column(screen, 'Interview'), ['Frontend Developer at Acme', 'React Engineer at Globex'], 'Move takes a job to the next column');
  await ctx.user.click(screen.getByRole('button', { name: 'Add' }));
  t.equal(screen.queryByRole('alert')?.textContent, 'Title and company are required', 'An empty form shows the error');
  await ctx.user.type(screen.getByLabelText('Title'), '  Node.js Developer ');
  await ctx.user.type(screen.getByLabelText('Company'), 'Umbrella');
  await ctx.user.click(screen.getByRole('button', { name: 'Add' }));
  t.equal(column(screen, 'Applied'), ['Node.js Developer at Umbrella'], 'Add puts the new job in Applied');
  t.ok(!screen.queryByRole('alert'), 'The error goes away after a valid add');
  t.equal([screen.getByLabelText('Title').value, screen.getByLabelText('Company').value], ['', ''], 'The inputs are cleared after adding');
  await ctx.user.click(screen.getByRole('button', { name: 'Move Node.js Developer' }));
  await ctx.user.click(screen.getByRole('button', { name: 'Move Node.js Developer' }));
  t.equal(column(screen, 'Offer'), ['Full Stack Developer at Initech', 'Node.js Developer at Umbrella'], 'A new job can be moved all the way to Offer');
}
