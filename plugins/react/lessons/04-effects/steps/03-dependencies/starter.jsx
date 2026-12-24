import { useEffect, useState } from 'react';

export default function UserProfile({ userId, loadUser }) {
  const [user, setUser] = useState(null);

  useEffect(() => {
    loadUser(userId).then(setUser);
  }, []);

  if (!user) return <p>Loading…</p>;
  return <p>Name: {user.name}</p>;
}
