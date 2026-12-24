const typeDefs = /* GraphQL */ `
  type Post {
    id: ID!
    title: String!
    body: String!
    status: String!   # TODO: use an enum PostStatus (DRAFT, PUBLISHED, ARCHIVED)
    likes: Int!
  }

  # TODO: enum PostStatus
  # TODO: input CreatePostInput (title, body, authorId - all required)

  type Query {
    posts: [Post!]!
  }

  # TODO: type Mutation with createPost(input: CreatePostInput!): Post!
`;

const resolvers = {
  Query: {
    posts: (_, __, { db }) => db.posts.all(),
  },
  // TODO: Mutation.createPost
};
