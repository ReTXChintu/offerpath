const typeDefs = /* GraphQL */ `
  type User {
    id: ID!
    name: String!
    role: String!
  }

  type Query {
    "The logged-in user, or null"
    me: User
  }
`;

// Runs once per request. The object you return becomes `context` (merged with { db }).
function createContext({ request, db }) {
  // TODO: read the "authorization" header: "Bearer <token>"
  // TODO: find the session for that token, then the user
  return { currentUser: null };
}

const resolvers = {
  Query: {
    me: (parent, args, context) => {
      // TODO: return the current user from the context
      return null;
    },
  },
};
