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
    // TODO: return the author with db.users.findById(post.authorId)
  },
};

// TODO: after Run, write how many DB calls "posts { title author { name } }" made.
const tripsForAuthors = 0;
