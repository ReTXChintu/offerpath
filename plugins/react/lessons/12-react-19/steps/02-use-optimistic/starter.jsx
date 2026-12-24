import { useOptimistic, useState } from 'react';

export default function LikeButton({ initialLikes, sendLike }) {
  const [likes, setLikes] = useState(initialLikes);

  async function like() {
    setLikes(await sendLike());
  }

  return (
    <div>
      <p>Likes: {likes}</p>
      <button onClick={like}>Like</button>
    </div>
  );
}
