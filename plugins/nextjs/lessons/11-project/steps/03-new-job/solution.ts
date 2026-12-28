// ==== file: app/exercises/27-final/jobs/actions.ts ====
"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { addJob } from "../jobs-store";

export type JobFormState = { error?: string };

export async function createJob(prev: JobFormState, formData: FormData): Promise<JobFormState> {
  const title = String(formData.get("title") ?? "").trim();
  const company = String(formData.get("company") ?? "").trim();

  if (title.length < 3) return { error: "Title must be at least 3 characters" };
  if (!company) return { error: "Company is required" };

  await addJob({ title, company });
  revalidatePath("/exercises/27-final/jobs");
  redirect("/exercises/27-final/jobs"); // must be outside try/catch
}

// ==== file: app/exercises/27-final/jobs/new/NewJobForm.tsx ====
"use client";

import { useActionState } from "react";
import { createJob, type JobFormState } from "../actions";

export default function NewJobForm() {
  const [state, formAction, pending] = useActionState<JobFormState, FormData>(createJob, {});
  return (
    <form action={formAction} style={{ display: "grid", gap: 8, maxWidth: 420 }}>
      <input name="title" placeholder="Job title" />
      <input name="company" placeholder="Company" />
      <button type="submit" disabled={pending}>
        {pending ? "Posting..." : "Post job"}
      </button>
      {state.error && <p role="alert" style={{ color: "#f87171" }}>{state.error}</p>}
    </form>
  );
}
