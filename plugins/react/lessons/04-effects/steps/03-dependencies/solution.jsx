import { useEffect, useState } from 'react';

export default function UserProfile({ userId, loadUser }) {
  const [user, setUser] = useState(null);

  useEffect(() => {
    let current = true;
    setUser(null);
    loadUser(userId).then((u) => {
      if (current) setUser(u);
    });
    return () => {
      current = false;
    };
  }, [userId, loadUser]);

  if (!user) return <p>Loading…</p>;
  return <p>Name: {user.name}</p>;
}
