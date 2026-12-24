const typeDefs = /* GraphQL */ `
  type User {
    id: ID!
    name: String!
    joinedAt: String!
    posts: [Post!]!
  }

  type Post {
    id: ID!
    title: String!
    author: User!
  }

  type Query {
    users: [User!]!
    posts: [Post!]!
  }
`;

const resolvers = {
  Query: {
    users: (_, __, { db }) => db.users.all(),
    posts: (_, __, { db }) => db.posts.all(),
  },
  User: {
    joinedAt: (user) => user.created_at,
    posts: (user, _, { db }) => db.posts.where('authorId', user.id),
  },
  Post: {
    author: (post, _, { db }) => db.users.findById(post.authorId),
  },
};
