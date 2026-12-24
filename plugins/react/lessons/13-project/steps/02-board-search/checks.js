import { within } from '@testing-library/react';

const JOBS = [
  { id: 'j1', title: 'Frontend Developer', company: 'Acme', status: 'applied' },
  { id: 'j2', title: 'React Engineer', company: 'Globex', status: 'interview' },
  { id: 'j3', title: 'Full Stack Developer', company: 'Initech', status: 'offer' },
  { id: 'j4', title: 'Backend Developer', company: 'Acme Labs', status: 'applied' },
];

function column(screen, name) {
  const heading = screen.queryByRole('heading', { level: 2, name });
  const section = heading?.closest('section') ?? heading?.parentElement;
  if (!section) return [];
  return within(section)
    .queryAllByRole('listitem')
    .map((li) => li.textContent.replace(/\s*Move .*$/, '').trim());
}

const all = (screen) => ['Applied', 'Interview', 'Offer'].flatMap((c) => column(screen, c));

export default async function check(ctx, t) {
  const { default: JobBoard } = await ctx.load();
  const { render, screen, fireEvent, act } = ctx.rtl;
  render(<JobBoard initialJobs={JOBS} />);
  const search = screen.queryByLabelText('Search jobs');
  if (!search) return t.fail('There is a Search jobs input', 'Add an input with the label "Search jobs".');
  t.ok(screen.queryByText('Showing 4 of 4 jobs'), 'It says "Showing 4 of 4 jobs" at first');
  fireEvent.change(search, { target: { value: 'ac' } });
  fireEvent.change(search, { target: { value: 'acme' } });
  t.equal(all(screen).length, 4, 'Right after typing, the list has not changed yet', 'The list changed at once. Filter with a debounced copy of the text, 200 ms after typing stops.');
  await act(() => ctx.sleep(400));
  t.equal(all(screen), ['Frontend Developer at Acme', 'Backend Developer at Acme Labs'], 'After the pause only matching jobs show (company matches too)');
  t.ok(screen.queryByText('Showing 2 of 4 jobs'), 'The count says "Showing 2 of 4 jobs"');
  await ctx.user.click(screen.getByRole('button', { name: 'Move Backend Developer' }));
  t.equal(column(screen, 'Interview'), ['Backend Developer at Acme Labs'], 'Moving works while searching');
  fireEvent.change(search, { target: { value: 'DEVELOPER' } });
  await act(() => ctx.sleep(300));
  t.equal(all(screen).length, 3, 'Case does not matter (3 developer jobs)');
  await ctx.user.type(screen.getByLabelText('Title'), 'Developer Advocate');
  await ctx.user.type(screen.getByLabelText('Company'), 'Hooli');
  await ctx.user.click(screen.getByRole('button', { name: 'Add' }));
  t.ok(column(screen, 'Applied').includes('Developer Advocate at Hooli'), 'A new matching job shows up while searching');
  t.ok(screen.queryByText('Showing 4 of 5 jobs'), 'The count updates after adding');
}
