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
    // name and id work with the DEFAULT resolver (same name as the DB column).
    // TODO: joinedAt -> the DB column is called created_at
    // TODO: posts    -> posts whose authorId is this user's id
  },
  Post: {
    // TODO: author -> the user whose id is post.authorId
  },
};
