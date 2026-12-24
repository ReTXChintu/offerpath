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

function requireUser(currentUser) {
  if (!currentUser) {
    throw new GraphQLError('You must be logged in', { extensions: { code: 'UNAUTHENTICATED' } });
  }
  return currentUser;
}

const forbidden = (message) => new GraphQLError(message, { extensions: { code: 'FORBIDDEN' } });

const resolvers = {
  Query: {
    me: (_, __, { currentUser }) => requireUser(currentUser),
    users: (_, __, { db }) => db.users.all(),
  },
  User: {
    email: (user, _, { currentUser }) => {
      const me = requireUser(currentUser);
      if (me.id !== user.id && me.role !== 'ADMIN') throw forbidden('Not allowed to see this email');
      return user.email;
    },
  },
  Mutation: {
    deleteUser: (_, { id }, { db, currentUser }) => {
      const me = requireUser(currentUser);
      if (me.role !== 'ADMIN') throw forbidden('Only an ADMIN can delete users');
      return db.users.delete(id);
    },
  },
};
