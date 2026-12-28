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
