// A Server Action with useActionState: validation, save, revalidate, redirect.
const NEW = '/exercises/27-final/jobs/new';

export default async function check(ctx, t) {
  ctx.has('app/exercises/27-final/jobs/actions.ts', [
    [/revalidatePath\s*\(/, 'createJob calls revalidatePath', 'Revalidate /exercises/27-final/jobs after saving, so the ISR list updates at once.'],
    [/\bredirect\s*\(/, 'createJob redirects', 'Redirect to the list after saving.'],
  ]);
  ctx.has('app/exercises/27-final/jobs/new/NewJobForm.tsx', [
    [/useActionState\s*(<[^>]*>)?\s*\(/, 'NewJobForm uses useActionState', 'Import useActionState from react and call it with createJob and an empty object.'],
    [/disabled=\{\s*pending\s*\}/, 'The button is disabled while pending', 'Set disabled to the pending flag.'],
  ]);
  const short = await ctx.postForm(NEW, { title: 'ab', company: 'X' });
  if (short.error) {
    t.fail('The new-job form posts to a Server Action', 'Connect the form: its action must be the one useActionState returns.');
    return;
  }
  t.ok(short.html.includes('Title must be at least 3 characters'), 'A short title shows "Title must be at least 3 characters"', 'Return that error for a title under 3 characters, and render state.error in <p role="alert">.');
  t.ok(/role="alert"/.test(short.html), 'The error is in <p role="alert">', 'Render the error in a paragraph with role="alert".');
  const noCo = await ctx.postForm(NEW, { title: 'Valid title', company: '  ' });
  t.ok(noCo.html.includes('Company is required'), 'An empty company shows "Company is required"', 'Validate the trimmed company too.');
  const title = `Job ${ctx.uid()}`;
  const ok = await ctx.postForm(NEW, { title, company: 'Checker Inc' });
  t.ok(ok.status === 303 && ctx.loc(ok).endsWith('/exercises/27-final/jobs'), 'A valid job redirects to the list (303)', `Got ${ok.status} → "${ctx.loc(ok)}". Call redirect() after saving.`);
  const jobs = await ctx.get('/exercises/27-final/api/jobs');
  let all = [];
  try {
    all = JSON.parse(jobs.text);
  } catch {
    /* not JSON */
  }
  t.ok(all.some((j) => j.title === title && j.company === 'Checker Inc'), 'The valid job is saved', 'Await addJob with the trimmed title and company before redirecting.');
  t.ok(!all.some((j) => j.title === 'ab' || j.title === 'Valid title'), 'Invalid jobs are not saved', 'Return the errors before calling addJob.');
}
