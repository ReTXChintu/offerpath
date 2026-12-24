const typeDefs = /* GraphQL */ `
  type User {
    id: ID!
    name: String!
  }

  type Post {
    id: ID!
    title: String!
    author: User!
  }

  type Query {
    posts: [Post!]!
  }
`;

// Runs once PER REQUEST.
function createContext({ db }) {
  return {
    loaders: {
      // TODO: userById: new DataLoader(async (ids) => { ... db.users.findByIds(ids) ... })
    },
  };
}

const resolvers = {
  Query: {
    posts: (_, __, { db }) => db.posts.all(),
  },
  Post: {
    // TODO: use context.loaders.userById.load(post.authorId) instead (this is N+1)
    author: (post, _, { db }) => db.users.findById(post.authorId),
  },
};
