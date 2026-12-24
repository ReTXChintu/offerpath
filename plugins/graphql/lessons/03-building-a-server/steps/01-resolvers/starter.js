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
    hello: (parent, args) => {
      // TODO: return "Hello, <args.name>!" or "Hello, world!" when there is no name
      return 'TODO';
    },
    users: (parent, args, context) => {
      // TODO: return all users from context.db
      return [];
    },
    user: (parent, args, context) => {
      // TODO: return the user with id args.id
      return null;
    },
  },
};
