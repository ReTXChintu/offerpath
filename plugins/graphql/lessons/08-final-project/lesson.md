---
id: final-project
title: Final project
order: 8
minutes: 5
interviewWeight: 2
topics: [graphql]
project: true
---

## step final-jobs-board
title: Final project: a jobs board API
kind: code
lang: javascript
check: lib
minutes: 5

### concept
Time to put everything together. You will build a small **jobs board** API from almost nothing: SDL, enums, an input type, a mutation, errors, the resolver chain and DataLoader.

The database tables (all ids are strings):

```text
companies:    { id, name, city }
jobs:         { id, title, type, salary, companyId }        type = FULL_TIME | PART_TIME | CONTRACT | INTERNSHIP
applications: { id, jobId, candidateName, email, status }   status = APPLIED | INTERVIEW | OFFER | REJECTED
```

Useful DB functions: `db.jobs.all()`, `db.jobs.where('type', 'CONTRACT')`, `db.jobs.findById(id)`, `db.companies.all()`, `db.companies.findByIds(ids)`, `db.jobs.where('companyId', id)`, `db.applications.where('jobId', id)`, `db.applications.insert({...})`.

Plan your work like in a real interview task:

1. Write the SDL first (it is the contract).
2. Root resolvers (`Query`, `Mutation`).
3. Relation resolvers (`Job.company`, `Company.jobs`, `Job.applications`, `Application.job`).
4. Errors for bad input.
5. DataLoader for `Job.company`.

### interview
If I had to build a GraphQL API from scratch, I would design the SDL first with the frontend, using enums for fixed values, input types for mutations and nullable fields where data can fail. Then I write root resolvers, relation resolvers using the parent argument, throw GraphQLErrors with codes for expected failures, and add DataLoaders in a per-request context to avoid N+1.

### task
Build this schema and its resolvers:

```graphql
enum JobType { FULL_TIME PART_TIME CONTRACT INTERNSHIP }
enum ApplicationStatus { APPLIED INTERVIEW OFFER REJECTED }

type Company { id: ID!  name: String!  city: String!  jobs: [Job!]! }
type Job { id: ID!  title: String!  type: JobType!  salary: Int!  company: Company!  applications: [Application!]! }
type Application { id: ID!  candidateName: String!  email: String!  status: ApplicationStatus!  job: Job! }

input ApplyInput { jobId: ID!  candidateName: String!  email: String! }

type Query {
  jobs(type: JobType): [Job!]!     # all jobs, or only one type
  job(id: ID!): Job                # null if not found
  companies: [Company!]!
}
type Mutation {
  applyToJob(input: ApplyInput!): Application!
}
```

Rules:

- `applyToJob`: if the job does not exist -> `GraphQLError` **`Job not found`**, code **`NOT_FOUND`**. If the email has no `@` -> **`Invalid email`**, code **`BAD_USER_INPUT`**. Otherwise insert with status `APPLIED` and return it.
- `Job.company` must use a **DataLoader** created per request (`createContext`): the query `jobs { title company { name } }` may use **at most 2** DB calls.

### hints
1. - Start by copying the SDL above into `typeDefs`.
   - `Query.jobs: (_, { type }, { db }) => (type ? db.jobs.where('type', type) : db.jobs.all())`
   - DataLoader: same as the DataLoader lesson, but with `db.companies.findByIds(ids)`.
   - `Application.job: (app, _, { db }) => db.jobs.findById(app.jobId)`
   - Check the job first, then the email, then `db.applications.insert({ ...input, status: 'APPLIED' })`.
