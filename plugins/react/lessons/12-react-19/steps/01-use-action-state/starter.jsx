import { useActionState, useState } from 'react';

export default function AddJobForm({ addJob }) {
  const [message, setMessage] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    const title = new FormData(e.currentTarget).get('title');
    await addJob(title);
    setMessage(`Added ${title}`);
  }

  return (
    <form onSubmit={handleSubmit}>
      <label>
        Job title <input name="title" />
      </label>
      <button>Add job</button>
      {message && <p>{message}</p>}
    </form>
  );
}
