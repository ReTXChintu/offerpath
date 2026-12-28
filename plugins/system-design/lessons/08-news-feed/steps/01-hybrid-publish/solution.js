function createFeed({ followersOf, threshold, inboxSize = 100 }) {
  const inboxes = new Map();

  function publish(post) {
    const followers = followersOf(post.authorId);
    if (followers.length >= threshold) return 0; // a celebrity: pulled at read time
    for (const f of followers) {
      const inbox = [post, ...(inboxes.get(f) || [])].slice(0, inboxSize);
      inboxes.set(f, inbox);
    }
    return followers.length;
  }

  function inboxOf(userId) {
    return inboxes.get(userId) || [];
  }

  return { publish, inboxOf };
}
