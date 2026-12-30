export default async function check(ctx, t) {
  const FIELDS = [
    ['name', 'Full name', 'text', 'name'],
    ['email', 'Email', 'email', 'email'],
    ['phone', 'Phone', 'tel', 'tel'],
    ['portfolio', 'Portfolio or GitHub', 'url', 'url'],
    ['years', 'Years of experience', 'number', null],
    ['resume', 'Resume (PDF)', 'file', null],
    ['note', 'Why this role?', null, null],
  ];
  const els = {};
  for (const [id] of FIELDS) els[id] = await ctx.el(`#${id}`);
  if (!t.ok(FIELDS.every(([id]) => !!els[id]), 'The seven fields are there', 'Keep the seven fields and their ids.')) return;

  const unlabelled = FIELDS.filter(([id, label]) => !(els[id].nameFrom === 'label' && els[id].name === label));
  t.ok(unlabelled.length === 0, 'Every field is named by its label', unlabelled.length ? `"${unlabelled[0][1]}" is not the label of its field yet (the field is named by ${namedBy(els[unlabelled[0][0]])}).` : '');

  const wrongType = FIELDS.filter(([id, , type]) => type && lower(els[id].attrs.type || 'text') !== type);
  t.ok(wrongType.length === 0, 'Email, phone, portfolio and years have the right type', wrongType.length ? `The "${wrongType[0][1]}" field is type="${lower(els[wrongType[0][0]].attrs.type || 'text')}".` : '');

  const noAuto = FIELDS.filter(([id, , , auto]) => auto && !tokens(els[id].attrs.autocomplete).includes(auto));
  t.ok(noAuto.length === 0, 'Name, email, phone and portfolio can be autofilled', noAuto.length ? `The "${noAuto[0][1]}" field needs autocomplete="${noAuto[0][3]}".` : '');

  // The browser's own verdicts on typed values.
  const v = async (id, value) => (await ctx.validity(`#${id}`, value)) ?? {};
  t.ok((await v('name', '')).valueMissing && (await v('email', '')).valueMissing && (await v('years', '')).valueMissing, 'Name, email and years are required', 'The browser accepts an empty name, email or years field. Make the three required.');
  t.ok((await v('email', 'asha@')).typeMismatch, 'The browser refuses "asha@" as an email', 'The browser accepts "asha@" in the email field. Which type validates an address?');
  t.ok((await v('phone', '')).valid && (await v('portfolio', '')).valid, 'Phone and portfolio stay optional', 'Phone and portfolio are optional: don\'t make them required.');
  t.ok((await v('portfolio', 'my site')).typeMismatch && (await v('portfolio', 'https://github.com/asha')).valid, 'The portfolio must be a URL', 'With type="url" the browser refuses "my site" and accepts https://github.com/asha.');
  t.ok((await v('years', '41')).rangeOverflow && (await v('years', '-1')).rangeUnderflow && (await v('years', '4')).valid, 'Years of experience: 0 to 40', 'The browser should refuse -1 and 41, and accept 4.');

  const resume = els.resume.attrs;
  t.ok('required' in resume && /pdf/i.test(resume.accept ?? ''), 'The resume is required, and only PDFs can be picked', 'required' in resume ? 'Limit the file picker to PDF files with the accept attribute.' : 'Make the resume required.');

  const note = els.note.attrs;
  const hint = squash(await ctx.text('#note-hint'));
  t.ok(note.maxlength === '600', 'The note takes at most 600 characters', 'Limit the textarea to 600 characters.');
  t.ok(/600/.test(hint) && tokens(note['aria-describedby']).includes('note-hint'), '"Up to 600 characters." is read with the note', hint ? 'Point the textarea\'s aria-describedby at note-hint.' : 'Give the note under the textarea the id note-hint.');
}
