// ==== file: app/exercises/27-final/jobs/actions.ts ====
"use server";

import { addJob } from "../jobs-store";

export type JobFormState = { error?: string };

// Exercise 27 — Server Action used with useActionState
// TODO: validate title (at least 3 characters) and company (required) and return
// the error messages from the task. Valid: add the job, refresh the list page,
// then send the visitor to /exercises/27-final/jobs.

export async function createJob(prev: JobFormState, formData: FormData): Promise<JobFormState> {
  return { error: "TODO: createJob is not written yet" };
}

// ==== file: app/exercises/27-final/jobs/new/NewJobForm.tsx ====
"use client";

import { createJob } from "../actions";

// Exercise 27
// TODO: connect the form to createJob with the action-state hook, disable the button
// while it runs, and show state.error in <p role="alert">.

export default function NewJobForm() {
  return (
    <form style={{ display: "grid", gap: 8, maxWidth: 420 }}>
      <input name="title" placeholder="Job title" />
      <input name="company" placeholder="Company" />
      <button type="submit">Post job</button>
    </form>
  );
}
