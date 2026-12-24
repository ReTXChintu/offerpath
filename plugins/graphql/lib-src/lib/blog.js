// The ready-made "blog" GraphQL API used by all CLIENT-side lessons.
import { GraphQLError } from 'graphql';
import { createSchema } from 'graphql-yoga';
import { createDb } from './db.js';
import { makeYoga } from './exec.js';

export const BLOG_SDL = /* GraphQL */ `
"A person who writes posts and comments."
type User {
  id: ID!
  name: String!
  email: String!
  role: Role!
  posts: [Post!]!
}

enum Role {
  ADMIN
  USER
}

enum PostStatus {
  DRAFT
  PUBLISHED
  ARCHIVED
}

type Post {
  id: ID!
  title: String!
  body: String!
  status: PostStatus!
  likes: Int!
  author: User!
  comments: [Comment!]!
}

type Comment {
  id: ID!
  text: String!
  author: User!
  post: Post!
}

type Query {
  "All users."
  users: [User!]!
  "One user. Throws a NOT_FOUND error if the id does not exist."
  user(id: ID!): User
  "Posts, optionally filtered by status. limit = how many to return."
  posts(status: PostStatus, limit: Int): [Post!]!
  "One post, or null if the id does not exist."
  post(id: ID!): Post
}

input CreatePostInput {
  title: String!
  body: String!
  authorId: ID!
  status: PostStatus = DRAFT
}

type Mutation {
  "Adds one like and returns the updated post."
  likePost(id: ID!): Post!
  "Creates a post. Throws NOT_FOUND 'Author not found' if authorId is wrong."
  createPost(input: CreatePostInput!): Post!
  "Changes the status of a post."
  updatePostStatus(id: ID!, status: PostStatus!): Post!
}
`.trim();

const notFound = (msg) => new GraphQLError(msg, { extensions: { code: 'NOT_FOUND' } });

export const blogResolvers = {
  Query: {
    users: (_, __, { db }) => db.users.all(),
    user: (_, { id }, { db }) => {
      const user = db.users.findById(id);
      if (!user) throw notFound(`User ${id} not found`);
      return user;
    },
    posts: (_, { status, limit }, { db }) => {
      let posts = status ? db.posts.where('status', status) : db.posts.all();
      if (limit != null) posts = posts.slice(0, limit);
      return posts;
    },
    post: (_, { id }, { db }) => db.posts.findById(id),
  },
  Mutation: {
    likePost: (_, { id }, { db }) => {
      const post = db.posts.findById(id);
      if (!post) throw notFound(`Post ${id} not found`);
      return db.posts.update(id, { likes: post.likes + 1 });
    },
    createPost: (_, { input }, { db }) => {
      if (!db.users.findById(input.authorId)) throw notFound('Author not found');
      return db.posts.insert({ ...input, likes: 0, created_at: '2026-01-01' });
    },
    updatePostStatus: (_, { id, status }, { db }) => {
      const post = db.posts.update(id, { status });
      if (!post) throw notFound(`Post ${id} not found`);
      return post;
    },
  },
  User: {
    posts: (user, _, { db }) => db.posts.where('authorId', user.id),
  },
  Post: {
    author: (post, _, { db }) => db.users.findById(post.authorId),
    comments: (post, _, { db }) => db.comments.where('postId', post.id),
  },
  Comment: {
    author: (c, _, { db }) => db.users.findById(c.authorId),
    post: (c, _, { db }) => db.posts.findById(c.postId),
  },
};

/** A fresh blog server with its own fresh database. */
export function createBlogServer() {
  const db = createDb();
  const schema = createSchema({ typeDefs: BLOG_SDL, resolvers: blogResolvers });
  const yoga = makeYoga({ schema, context: () => ({ db }) });
  return { yoga, db };
}
