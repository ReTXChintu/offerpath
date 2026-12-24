const typeDefs = /* GraphQL */ `
  type User {
    id: ID!
    name: String!
    email: String!
  }

  type Query {
    hello(name: String): String!
    users: [User!]!
    user(id: ID!): User
  }
`;

const resolvers = {
  Query: {
    // (parent, args, context, info)
    hello: (parent, args) => `Hello, ${args.name ?? 'world'}!`,
    users: (parent, args, context) => context.db.users.all(),
    user: (parent, args, context) => context.db.users.findById(args.id),
  },
};
