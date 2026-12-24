const typeDefs = /* GraphQL */ `
  enum JobType {
    FULL_TIME
    PART_TIME
    CONTRACT
    INTERNSHIP
  }

  enum ApplicationStatus {
    APPLIED
    INTERVIEW
    OFFER
    REJECTED
  }

  type Company {
    id: ID!
    name: String!
    city: String!
    jobs: [Job!]!
  }

  type Job {
    id: ID!
    title: String!
    type: JobType!
    salary: Int!
    company: Company!
    applications: [Application!]!
  }

  type Application {
    id: ID!
    candidateName: String!
    email: String!
    status: ApplicationStatus!
    job: Job!
  }

  input ApplyInput {
    jobId: ID!
    candidateName: String!
    email: String!
  }

  type Query {
    jobs(type: JobType): [Job!]!
    job(id: ID!): Job
    companies: [Company!]!
  }

  type Mutation {
    applyToJob(input: ApplyInput!): Application!
  }
`;

// Runs once per request: fresh loaders, fresh cache.
function createContext({ db }) {
  return {
    loaders: {
      companyById: new DataLoader(async (ids) => {
        const rows = db.companies.findByIds(ids);
        return ids.map((id) => rows.find((c) => c.id === id) ?? null);
      }),
    },
  };
}

const resolvers = {
  Query: {
    jobs: (_, { type }, { db }) => (type ? db.jobs.where('type', type) : db.jobs.all()),
    job: (_, { id }, { db }) => db.jobs.findById(id),
    companies: (_, __, { db }) => db.companies.all(),
  },
  Mutation: {
    applyToJob: (_, { input }, { db }) => {
      if (!db.jobs.findById(input.jobId)) {
        throw new GraphQLError('Job not found', { extensions: { code: 'NOT_FOUND' } });
      }
      if (!input.email.includes('@')) {
        throw new GraphQLError('Invalid email', { extensions: { code: 'BAD_USER_INPUT', field: 'email' } });
      }
      return db.applications.insert({ ...input, status: 'APPLIED' });
    },
  },
  Company: {
    jobs: (company, _, { db }) => db.jobs.where('companyId', company.id),
  },
  Job: {
    company: (job, _, { loaders }) => loaders.companyById.load(job.companyId),
    applications: (job, _, { db }) => db.applications.where('jobId', job.id),
  },
  Application: {
    job: (application, _, { db }) => db.jobs.findById(application.jobId),
  },
};
