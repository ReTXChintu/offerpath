function createFeed({ followersOf, threshold, inboxSize = 100 }) {
  const inboxes = new Map();

  function publish(post) {
    const followers = followersOf(post.authorId);
    for (const f of followers) {
      const inbox = inboxes.get(f) || [];
      inbox.push(post);
      inboxes.set(f, inbox);
    }
    return followers.length;
  }

  function inboxOf(userId) {
    return inboxes.get(userId);
  }

  return { publish, inboxOf };
}
