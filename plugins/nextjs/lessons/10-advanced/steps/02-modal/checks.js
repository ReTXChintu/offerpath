// A @modal slot in the layout and an intercepting (.)photo route.
export default async function check(ctx, t) {
  ctx.has('app/exercises/24-modal/layout.tsx', [
    [/\bmodal\b[\s\S]*\{\s*modal\s*\}/, 'layout.tsx accepts and renders {modal}', 'Add modal to the props and render it after the children.'],
  ]);
  ctx.has('app/exercises/24-modal/@modal/(.)photo/[id]/page.tsx', [
    [/await\s+params/, 'The intercepting page awaits params', 'Read id from the awaited params.'],
    [/<Modal\b/, 'The intercepting page renders <Modal>', 'Wrap the content in Modal from ../../../Modal.'],
    [/\(modal\)/, 'It says "(modal)"', 'Render the heading Photo {id} (modal).'],
  ]);
  const g = await ctx.get('/exercises/24-modal');
  if (ctx.down(g)) return;
  t.ok(g.status === 200, 'The gallery answers 200', `Got ${g.status}. Look at the dev server output below.`);
  t.ok(!g.html.includes('data-testid="modal"'), 'The gallery shows no modal by itself', 'The slot renders default.tsx (nothing) when no photo is open.');
  const full = await ctx.get('/exercises/24-modal/photo/2');
  t.ok(full.status === 200 && full.html.includes('Photo 2 (full page)'), 'A direct visit to /photo/2 shows the full page', `Got ${full.status}.`);
  t.ok(!full.html.includes('data-testid="modal"'), 'A direct visit does not show the modal', 'Interception happens only on a navigation inside the app.');
}
