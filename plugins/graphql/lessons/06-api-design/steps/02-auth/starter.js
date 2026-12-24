const typeDefs = /* GraphQL */ `
  type User {
    id: ID!
    name: String!
    role: String!
    "Only the user themself or an ADMIN may see this"
    email: String
  }

  type Query {
    me: User
    users: [User!]!
  }

  type Mutation {
    "ADMIN only"
    deleteUser(id: ID!): Boolean!
  }
`;

const resolvers = {
  Query: {
    // TODO: UNAUTHENTICATED if there is no currentUser
    me: (_, __, { currentUser }) => currentUser,
    users: (_, __, { db }) => db.users.all(),
  },
  User: {
    // TODO: only the user themself or an ADMIN (else FORBIDDEN / UNAUTHENTICATED)
    email: (user) => user.email,
  },
  Mutation: {
    // TODO: only an ADMIN may delete
    deleteUser: (_, { id }, { db }) => db.users.delete(id),
  },
};
