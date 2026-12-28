// Fake data layer used by many exercises.
// Every function waits a little, like a real database would.

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type Job = { id: string; title: string; company: string; location: string; tags: string[] };
export type Company = { id: string; name: string; city: string };
export type Post = { slug: string; title: string; body: string };

const JOBS: Job[] = [
  { id: "1", title: "React Developer", company: "Acme", location: "Remote", tags: ["react", "typescript"] },
  { id: "2", title: "Next.js Engineer", company: "Globex", location: "Bengaluru", tags: ["nextjs", "react"] },
  { id: "3", title: "Node.js Backend Developer", company: "Initech", location: "Pune", tags: ["node", "nestjs"] },
  { id: "4", title: "Go Developer", company: "Umbrella", location: "Remote", tags: ["go"] },
  { id: "5", title: "Full Stack Developer", company: "Hooli", location: "Hyderabad", tags: ["react", "node"] },
];

const COMPANIES: Company[] = [
  { id: "acme", name: "Acme", city: "Remote" },
  { id: "globex", name: "Globex", city: "Bengaluru" },
  { id: "initech", name: "Initech", city: "Pune" },
];

const POSTS: Post[] = [
  { slug: "hello-nextjs", title: "Hello Next.js", body: "The App Router uses folders for routes." },
  { slug: "server-components", title: "Why Server Components", body: "They run only on the server and send no JS." },
  { slug: "caching-101", title: "Caching 101", body: "Static, dynamic and revalidated pages." },
];

export async function getJobs(): Promise<Job[]> {
  await sleep(150);
  return JOBS;
}

export async function getCompanies(): Promise<Company[]> {
  await sleep(150);
  return COMPANIES;
}

export async function getPosts(): Promise<Post[]> {
  await sleep(50);
  return POSTS;
}

export async function getPost(slug: string): Promise<Post | undefined> {
  await sleep(50);
  return POSTS.find((p) => p.slug === slug);
}
