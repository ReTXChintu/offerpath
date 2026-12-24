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
  const header = request.headers.get('authorization') ?? '';
  const token = header.replace(/^Bearer\s+/i, '');
  const session = token ? db.sessions.where('token', token)[0] : undefined;
  return { currentUser: session ? db.users.findById(session.userId) : null };
}

const resolvers = {
  Query: {
    me: (parent, args, context) => context.currentUser,
  },
};
