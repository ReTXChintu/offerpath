const typeDefs = /* GraphQL */ `
  type Company {
    id: ID!
    name: String!
    city: String!
    # TODO: jobs
  }

  # TODO: enum JobType, enum ApplicationStatus
  # TODO: type Job, type Application
  # TODO: input ApplyInput

  type Query {
    companies: [Company!]!
    # TODO: jobs(type: JobType), job(id: ID!)
  }

  # TODO: type Mutation { applyToJob(input: ApplyInput!): Application! }
`;

// Runs once per request.
function createContext({ db }) {
  return {
    loaders: {
      // TODO: companyById DataLoader using db.companies.findByIds(ids)
    },
  };
}

const resolvers = {
  Query: {
    companies: (_, __, { db }) => db.companies.all(),
    // TODO
  },
  // TODO: Mutation, Company, Job, Application
};
