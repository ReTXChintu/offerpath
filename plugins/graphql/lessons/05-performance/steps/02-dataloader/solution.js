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

// Runs once PER REQUEST, so every request gets a fresh loader (fresh cache).
function createContext({ db }) {
  return {
    loaders: {
      userById: new DataLoader(async (ids) => {
        const rows = db.users.findByIds(ids); // ONE query: WHERE id IN (...)
        // Same length and same order as ids. null for a missing id.
        return ids.map((id) => rows.find((u) => u.id === id) ?? null);
      }),
    },
  };
}

const resolvers = {
  Query: {
    posts: (_, __, { db }) => db.posts.all(),
  },
  Post: {
    author: (post, _, { loaders }) => loaders.userById.load(post.authorId),
  },
};
