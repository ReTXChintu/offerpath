export default async function check(ctx, t) {
  const rules = mine(await ctx.rules());
  const reduced = rules.filter((r) => r.media.some((m) => /prefers-reduced-motion:\s*reduce/.test(m)));
  const normal = rules.filter((r) => !r.media.length);
  t.ok(reduced.length > 0, 'There is a block for prefers-reduced-motion: reduce', 'Add @media (prefers-reduced-motion: reduce) { … }.');

  const off = (selector, property, value) => rulesFor(reduced, selector).some((r) => r.declarations[property] === value);
  t.ok(off('.pulse', 'animation-name', 'none'), 'With reduced motion, the dot stops pulsing', 'Inside the block, set the animation of .pulse to none.');
  t.ok(off('.card', 'transition-property', 'none') || off('.card', 'transition-duration', '0s'), 'The card has no transition', 'Inside the block, set the transition of .card to none.');
  t.ok(off('.card:hover', 'transform', 'none'), 'The card does not move on hover', 'Inside the block, set the transform of .card:hover to none.');
  t.ok(off('html', 'scroll-behavior', 'auto') || off(':root', 'scroll-behavior', 'auto'), 'Scrolling is instant', 'Inside the block, set scroll-behavior to auto on html.');

  const still = (selector, property, value) => rulesFor(normal, selector).some((r) => r.declarations[property] === value);
  t.ok(still('.pulse', 'animation-name', 'pulse') && still('.card:hover', 'transform', 'translateY(-6px)') && still('html', 'scroll-behavior', 'smooth'), 'With no preference, everything still moves', 'Leave the existing rules as they are and only add the media query.');
}
