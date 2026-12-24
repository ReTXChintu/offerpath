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
      if (!db.users.findById(input.authorId)) {
        throw new GraphQLError('Author not found', { extensions: { code: 'NOT_FOUND' } });
      }
      if (!input.title.trim()) {
        throw new GraphQLError('Title must not be empty', {
          extensions: { code: 'BAD_USER_INPUT', field: 'title' },
        });
      }
      return db.posts.insert({ ...input, status: 'DRAFT', likes: 0 });
    },
  },
};
