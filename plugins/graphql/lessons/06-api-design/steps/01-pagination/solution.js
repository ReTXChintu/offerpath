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
      if (first < 1 || first > 20) {
        throw new GraphQLError('first must be between 1 and 20', { extensions: { code: 'BAD_USER_INPUT' } });
      }
      const all = db.posts.all();
      const start = after ? all.findIndex((p) => p.id === fromCursor(after)) + 1 : 0;
      const page = all.slice(start, start + first);
      const edges = page.map((post) => ({ cursor: toCursor(post.id), node: post }));
      return {
        edges,
        totalCount: all.length,
        pageInfo: {
          hasNextPage: start + first < all.length,
          endCursor: edges.length ? edges[edges.length - 1].cursor : null,
        },
      };
    },
  },
};
