export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['createFeed']);
  if (!mod) return;
  const graph = {
    asha: ['ravi', 'meera'],
    star: Array.from({ length: 1000 }, (_, i) => `fan${i}`),
    ravi: ['asha'],
  };
  const followersOf = (id) => graph[id] || [];
  const made = attempt(() => mod.createFeed({ followersOf, threshold: 1000, inboxSize: 3 }));
  if (made.error) return t.fail('createFeed runs', `It threw: ${describeError(made.error)}`);
  const feed = made.value;
  const ids = (list) => (Array.isArray(list) ? list.map((p) => p.id) : list);

  eq(t, feed.publish({ id: 1, authorId: 'asha', at: 10 }), 2, 'A normal author fans out: 2 inbox writes for 2 followers');
  eq(t, ids(feed.inboxOf('ravi')), [1], 'The post is in a follower\'s inbox');
  eq(t, feed.inboxOf('nobody'), [], 'A user with no inbox gets an empty array', 'Return an empty array, not undefined, so callers can always loop over it.');

  const writes = feed.publish({ id: 2, authorId: 'star', at: 11 });
  eq(t, writes, 0, 'A celebrity (1,000 followers, threshold 1,000) does not fan out', `${writes} inbox writes for one post. At or above the threshold, skip the fan-out: their posts are pulled at read time.`);
  eq(t, feed.inboxOf('fan7'), [], 'No celebrity post lands in a fan\'s inbox');

  feed.publish({ id: 3, authorId: 'asha', at: 12 });
  feed.publish({ id: 4, authorId: 'asha', at: 13 });
  eq(t, ids(feed.inboxOf('meera')), [4, 3, 1], 'The inbox is newest first', ids(feed.inboxOf('meera'))[0] === 1 ? 'New posts were added at the end. Put them at the front.' : undefined);
  feed.publish({ id: 5, authorId: 'asha', at: 14 });
  eq(t, ids(feed.inboxOf('meera')), [5, 4, 3], 'The inbox keeps only inboxSize posts (the oldest is dropped)');
}
