const typeDefs = /* GraphQL */ `
  type Post {
    id: ID!
    title: String!
  }

  type PostEdge {
    cursor: String!
    node: Post!
  }

  type PageInfo {
    hasNextPage: Boolean!
    endCursor: String
  }

  type PostConnection {
    edges: [PostEdge!]!
    pageInfo: PageInfo!
    totalCount: Int!
  }

  type Query {
    postsConnection(first: Int!, after: String): PostConnection!
  }
`;

const resolvers = {
  Query: {
    postsConnection: (_, { first, after }, { db }) => {
      // TODO 1: first must be 1..20, else GraphQLError with code BAD_USER_INPUT
      // TODO 2: find where to start (after the post with id fromCursor(after))
      // TODO 3: build edges with toCursor(post.id), pageInfo and totalCount
      return {
        edges: [],
        pageInfo: { hasNextPage: false, endCursor: null },
        totalCount: 0,
      };
    },
  },
};
