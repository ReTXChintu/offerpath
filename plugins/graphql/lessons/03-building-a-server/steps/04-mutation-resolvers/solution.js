const typeDefs = /* GraphQL */ `
  type Post {
    id: ID!
    title: String!
    body: String!
    status: PostStatus!
    likes: Int!
  }

  enum PostStatus {
    DRAFT
    PUBLISHED
    ARCHIVED
  }

  input CreatePostInput {
    title: String!
    body: String!
    authorId: ID!
  }

  type Query {
    posts: [Post!]!
  }

  type Mutation {
    createPost(input: CreatePostInput!): Post!
  }
`;

const resolvers = {
  Query: {
    posts: (_, __, { db }) => db.posts.all(),
  },
  Mutation: {
    createPost: (_, { input }, { db }) => db.posts.insert({ ...input, status: 'DRAFT', likes: 0 }),
  },
};
