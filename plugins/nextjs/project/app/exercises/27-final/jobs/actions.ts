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
