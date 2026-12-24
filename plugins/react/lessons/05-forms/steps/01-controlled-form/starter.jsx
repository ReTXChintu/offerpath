import { useState } from 'react';

export default function SignupForm({ onSubmit }) {
  return (
    <form>
      <label>
        Email <input name="email" />
      </label>
      <label>
        Password <input name="password" type="password" />
      </label>
      <button type="submit">Sign up</button>
    </form>
  );
}
