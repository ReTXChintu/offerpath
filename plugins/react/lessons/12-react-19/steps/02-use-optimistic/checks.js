export default async function check(ctx, t) {
  const { default: LikeButton } = await ctx.load();
  const { render, screen, act } = ctx.rtl;
  let answer = null;
  const sendLike = () =>
    new Promise((resolve, reject) => {
      answer = { resolve, reject };
    });
  render(<LikeButton initialLikes={10} sendLike={sendLike} />);
  const likes = () => screen.queryByText(/^Likes:/)?.textContent;
  t.equal(likes(), 'Likes: 10', 'It starts with the initial likes');
  await ctx.user.click(screen.getByRole('button', { name: 'Like' }));
  t.equal(likes(), 'Likes: 11', 'The count goes up at once, before the server answers', likes() === 'Likes: 10' ? 'The count only changes after sendLike finishes. Show an optimistic value with useOptimistic.' : undefined);
  await act(async () => answer?.resolve(42));
  t.equal(likes(), 'Likes: 42', 'Then it shows the server’s number');
  await ctx.user.click(screen.getByRole('button', { name: 'Like' }));
  t.equal(likes(), 'Likes: 43', 'A second like is optimistic too');
  await act(async () => answer?.reject(new Error('offline')));
  t.equal(likes(), 'Likes: 42', 'A failed like goes back to the old number');
  t.equal(screen.queryByRole('alert')?.textContent, 'Could not save your like', 'A failed like shows "Could not save your like"');
}
