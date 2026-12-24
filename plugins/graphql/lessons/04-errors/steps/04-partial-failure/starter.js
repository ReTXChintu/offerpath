const typeDefs = /* GraphQL */ `
  type Post {
    id: ID!
    title: String!
    # TODO: the reviews service can fail. Should this field really be non-null?
    rating: Float!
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
    // Calls a remote "reviews service". It times out for post 2.
    rating: (post, _, { db }) => db.reviews.averageFor(post.id),
  },
};
