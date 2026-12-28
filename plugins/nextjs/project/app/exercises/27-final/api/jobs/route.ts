import { listJobs } from "../../jobs-store";

// Used by the checks (and handy for you): the jobs in the in-memory store, as JSON.
export async function GET() {
  return Response.json(await listJobs());
}
