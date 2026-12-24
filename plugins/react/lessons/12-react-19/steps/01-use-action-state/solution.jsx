import { useActionState, useState } from 'react';

export default function AddJobForm({ addJob }) {
  const [state, formAction, isPending] = useActionState(
    async (previous, formData) => {
      const title = String(formData.get('title') ?? '').trim();
      if (!title) return { error: 'Title is required', message: null };
      try {
        await addJob(title);
      } catch {
        return { error: 'Could not add the job', message: null };
      }
      return { error: null, message: `Added ${title}` };
    },
    { error: null, message: null },
  );

  return (
    <form action={formAction}>
      <label>
        Job title <input name="title" />
      </label>
      <button disabled={isPending}>{isPending ? 'Adding…' : 'Add job'}</button>
      {state.error && <p role="alert">{state.error}</p>}
      {state.message && <p>{state.message}</p>}
    </form>
  );
}
