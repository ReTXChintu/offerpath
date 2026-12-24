import { useState } from 'react';

export default function SignupForm({ onSubmit }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState([]);

  function handleSubmit(e) {
    e.preventDefault();
    const next = [];
    if (!email.includes('@')) next.push('Enter a valid email');
    if (password.length < 8) next.push('Password must be at least 8 characters');
    setErrors(next);
    if (next.length === 0) onSubmit({ email: email.trim(), password });
  }

  return (
    <form onSubmit={handleSubmit}>
      <label>
        Email <input name="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label>
        Password{' '}
        <input
          name="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      {errors.map((msg) => (
        <p key={msg} role="alert">
          {msg}
        </p>
      ))}
      <button type="submit" disabled={!email || !password}>
        Sign up
      </button>
    </form>
  );
}
