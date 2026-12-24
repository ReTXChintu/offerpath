// User 3 (Chen) deleted the account.
db.users.delete('3');

const typeDefs = /* GraphQL */ `
  type Post {
    id: ID!
    title: String!
    author: User!   # keep this non-null: a post always has an author
  }

  type User {
    id: ID!
    name: String!
  }

  type Query {
    # TODO: change this so ONE broken post does not remove the whole list
    posts: [Post!]!
  }
`;

const resolvers = {
  Query: {
    posts: (_, __, { db }) => db.posts.all(),
  },
  Post: {
    author: (post, _, { db }) => {
      const user = db.users.findById(post.authorId);
      if (!user) throw new GraphQLError('Author account was deleted', { extensions: { code: 'NOT_FOUND' } });
      return user;
    },
  },
};
