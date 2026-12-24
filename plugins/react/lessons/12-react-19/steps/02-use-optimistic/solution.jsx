import { useOptimistic, useState } from 'react';

export default function LikeButton({ initialLikes, sendLike }) {
  const [likes, setLikes] = useState(initialLikes);
  const [error, setError] = useState(null);
  const [shownLikes, addOptimistic] = useOptimistic(likes, (current, n) => current + n);

  async function likeAction() {
    setError(null);
    addOptimistic(1);
    try {
      setLikes(await sendLike());
    } catch {
      setError('Could not save your like');
    }
  }

  return (
    <form action={likeAction}>
      <p>Likes: {shownLikes}</p>
      <button>Like</button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
