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

const resolvers = {
  Query: {
    posts: (_, __, { db }) => db.posts.all(),
  },
  Post: {
    author: (post, _, { db }) => db.users.findById(post.authorId),
  },
};

// 1 query for the posts + 5 queries (one per post) = 6
const tripsForAuthors = 6;
