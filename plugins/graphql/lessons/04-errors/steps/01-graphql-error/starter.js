const typeDefs = /* GraphQL */ `
  type Post {
    id: ID!
    title: String!
    authorId: ID!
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
    createPost: (_, { input }, { db }) => {
      // TODO 1: author must exist   -> GraphQLError 'Author not found', code NOT_FOUND
      // TODO 2: title must not be empty -> 'Title must not be empty', code BAD_USER_INPUT, field 'title'
      return db.posts.insert({ ...input, status: 'DRAFT', likes: 0 });
    },
  },
};
