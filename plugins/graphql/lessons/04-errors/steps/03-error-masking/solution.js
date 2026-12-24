const typeDefs = /* GraphQL */ `
  type Post {
    id: ID!
    title: String!
    status: String!
  }

  type Query {
    posts: [Post!]!
  }

  type Mutation {
    publishPost(id: ID!): Post
  }
`;

// Pretend this sends emails. It breaks for post 3 (an UNEXPECTED problem).
function notifySubscribers(post) {
  if (post.id === '3') {
    throw new Error('SMTP login failed for mailer@10.0.0.5 (password expired)');
  }
}

const resolvers = {
  Query: {
    posts: (_, __, { db }) => db.posts.all(),
  },
  Mutation: {
    publishPost: (_, { id }, { db }) => {
      const post = db.posts.findById(id);
      if (!post) {
        throw new GraphQLError('Post not found', { extensions: { code: 'NOT_FOUND' } });
      }
      if (post.status === 'ARCHIVED') {
        throw new GraphQLError('Cannot publish an archived post', { extensions: { code: 'BAD_USER_INPUT' } });
      }

      notifySubscribers(post); // unexpected errors from here must stay masked
      return db.posts.update(id, { status: 'PUBLISHED' });
    },
  },
};
