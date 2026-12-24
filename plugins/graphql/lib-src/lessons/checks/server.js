// Hidden checks for the SDL and SERVER lessons (the learner writes schema + resolvers).
import { isEnumType, isInputObjectType } from 'graphql';
import { Fail, expect, errorList } from '../../lib/tester.js';
import { toCursor } from '../../lib/learner.js';

const tripsText = (r) => r.trips.map((s, i) => `    ${i + 1}. ${s}`).join('\n');

function fieldType(schema, typeName, fieldName) {
  const type = schema.getType(typeName);
  const field = type?.getFields?.()[fieldName];
  return field ? String(field.type) : null;
}

function expectFieldType(schema, typeName, fieldName, want, why) {
  const got = fieldType(schema, typeName, fieldName);
  if (!got) throw new Fail(`The schema has no field ${typeName}.${fieldName}.`);
  if (got !== want) throw new Fail(`${typeName}.${fieldName} should have type ${want}${why ? ` (${why})` : ''}, but it is ${got}.`);
}

async function freshLoaderCheck(t, h, loaderName) {
  await t.test('A NEW DataLoader is created for every request', async () => {
    const s = h.build();
    if (typeof s.mod.createContext !== 'function') throw new Fail('Declare a function createContext({ db }) that creates the loaders.');
    const request = new Request('http://localhost/graphql');
    const a = await s.mod.createContext({ request, db: s.db });
    const b = await s.mod.createContext({ request, db: s.db });
    const la = a?.loaders?.[loaderName];
    const lb = b?.loaders?.[loaderName];
    if (!la || typeof la.load !== 'function') throw new Fail(`createContext must return { loaders: { ${loaderName}: new DataLoader(...) } }.`);
    if (la === lb) {
      throw new Fail('createContext returned the SAME loader object twice. Create the DataLoader INSIDE createContext, so each request gets its own cache (no stale data, no data leaking between users).');
    }
  });
}

const PRODUCTS = [
  { id: '1', name: 'Keyboard', price: 49.99, inStock: true, tags: ['usb', 'mechanical'], rating: 4.6 },
  { id: '2', name: 'Mouse', price: 19.5, inStock: false, tags: [], rating: null },
];

const POSTS_WITH_AUTHORS = [
  { title: 'GraphQL in 5 minutes', author: { name: 'Bob Kumar' } },
  { title: 'REST vs GraphQL', author: { name: 'Alice Smith' } },
  { title: 'DataLoader explained', author: { name: 'Chen Li' } },
  { title: 'My draft about caching', author: { name: 'Alice Smith' } },
  { title: 'Old news', author: { name: 'Bob Kumar' } },
];

const POSTS_AUTHORS_QUERY = '{ posts { title author { name } } }';

export const serverSpecs = {
  // ---------------------------------------------------------------- SDL
  'schema-and-types': {
    resolvers: { Query: { products: () => PRODUCTS } },
    tryIt: [{ title: 'Test query', query: '{ products { id name price inStock tags rating } }' }],
    fields: {
      'Product.name': { type: 'String!', why: 'text, never null' },
      'Product.price': { type: 'Float!', why: 'decimal number, never null' },
      'Product.inStock': { type: 'Boolean!', why: 'true/false, never null' },
      'Product.tags': { type: '[String!]!', why: 'the list is never null and has no null items' },
      'Product.rating': { type: 'Float', why: 'it CAN be null, so no !' },
      'Query.products': { type: '[Product!]!', why: 'a non-null list of non-null products' },
    },
  },

  // ---------------------------------------------------------------- resolvers
  resolvers: {
    tryIt: [{ title: 'Test query', query: '{\n  hello(name: "GraphQL")\n  users { id name }\n  user(id: "2") { name email }\n}' }],
    check: async (t, h) => {
      const s = h.build();
      await t.test('hello(name: "Asha") returns "Hello, Asha!"', async () => {
        const r = await s.run('{ hello(name: "Asha") }');
        expect.noErrors(r);
        expect.data(r, { hello: 'Hello, Asha!' }, 'Use args.name.');
      });
      await t.test('hello without a name returns "Hello, world!"', async () => {
        const r = await s.run('{ hello }');
        expect.noErrors(r);
        expect.data(r, { hello: 'Hello, world!' }, 'args.name is undefined when no name is given. Use args.name ?? "world".');
      });
      await t.test('users returns all 3 users', async () => {
        const r = await s.run('{ users { id name } }');
        expect.noErrors(r);
        expect.data(r, { users: [{ id: '1', name: 'Alice Smith' }, { id: '2', name: 'Bob Kumar' }, { id: '3', name: 'Chen Li' }] }, 'Return context.db.users.all().');
      });
      await t.test('user(id: "2") returns Bob', async () => {
        const r = await s.run('{ user(id: "2") { name email } }');
        expect.noErrors(r);
        expect.data(r, { user: { name: 'Bob Kumar', email: 'bob@example.com' } }, 'Use context.db.users.findById(args.id).');
      });
      await t.test('user(id: "99") returns null', async () => {
        const r = await s.run('{ user(id: "99") { name } }');
        expect.noErrors(r);
        expect.data(r, { user: null });
      });
    },
  },

  'resolver-chain': {
    tryIt: [
      { title: 'Users with joinedAt and posts', query: '{\n  users {\n    name\n    joinedAt\n    posts { title }\n  }\n}' },
      { title: 'Posts with author', query: POSTS_AUTHORS_QUERY },
    ],
    check: async (t, h) => {
      const s = h.build();
      await t.test('User.joinedAt comes from created_at', async () => {
        const r = await s.run('{ users { name joinedAt } }');
        expect.noErrors(r, 'Add User.joinedAt: (user) => user.created_at');
        expect.data(r, { users: [
          { name: 'Alice Smith', joinedAt: '2024-01-10' },
          { name: 'Bob Kumar', joinedAt: '2024-02-14' },
          { name: 'Chen Li', joinedAt: '2024-03-03' },
        ] });
      });
      await t.test('User.posts returns the posts of that user', async () => {
        const r = await s.run('{ users { name posts { title } } }');
        expect.noErrors(r);
        expect.data(r, { users: [
          { name: 'Alice Smith', posts: [{ title: 'REST vs GraphQL' }, { title: 'My draft about caching' }] },
          { name: 'Bob Kumar', posts: [{ title: 'GraphQL in 5 minutes' }, { title: 'Old news' }] },
          { name: 'Chen Li', posts: [{ title: 'DataLoader explained' }] },
        ] }, "Use the parent: db.posts.where('authorId', user.id)");
      });
      await t.test('Post.author returns the right user', async () => {
        const r = await s.run(POSTS_AUTHORS_QUERY);
        expect.noErrors(r, 'Add Post.author: (post, _, { db }) => db.users.findById(post.authorId)');
        expect.data(r, { posts: POSTS_WITH_AUTHORS });
      });
    },
  },

  context: {
    tryIt: [
      { title: 'As Bob (Authorization: Bearer token-bob)', query: '{ me { id name role } }', headers: { authorization: 'Bearer token-bob' } },
      { title: 'Without a token', query: '{ me { id name role } }' },
    ],
    check: async (t, h) => {
      const s = h.build();
      await t.test('createContext is declared', () => {
        if (typeof s.mod.createContext !== 'function') throw new Fail('Declare function createContext({ request, db }) { ... }');
      });
      await t.test('With "Bearer token-alice", me is Alice', async () => {
        const r = await s.run('{ me { name role } }', { headers: { authorization: 'Bearer token-alice' } });
        expect.noErrors(r);
        expect.data(r, { me: { name: 'Alice Smith', role: 'ADMIN' } }, 'Read request.headers.get("authorization"), remove "Bearer ", find the session, then the user.');
      });
      await t.test('With "Bearer token-chen", me is Chen', async () => {
        const r = await s.run('{ me { name } }', { headers: { authorization: 'Bearer token-chen' } });
        expect.noErrors(r);
        expect.data(r, { me: { name: 'Chen Li' } });
      });
      await t.test('Without a header, me is null (and no error)', async () => {
        const r = await s.run('{ me { name } }');
        expect.noErrors(r, 'When there is no header, return { currentUser: null } instead of throwing.');
        expect.data(r, { me: null });
      });
      await t.test('With an unknown token, me is null', async () => {
        const r = await s.run('{ me { name } }', { headers: { authorization: 'Bearer nope' } });
        expect.noErrors(r);
        expect.data(r, { me: null });
      });
    },
  },

  'mutation-resolvers': {
    tryIt: [
      { title: 'Create a post', query: 'mutation {\n  createPost(input: { title: "Hello", body: "World", authorId: "2" }) {\n    id title status likes\n  }\n}' },
    ],
    check: async (t, h) => {
      const { schema } = h.first;
      await t.test('PostStatus is an enum with DRAFT, PUBLISHED, ARCHIVED', () => {
        const e = schema.getType('PostStatus');
        if (!e || !isEnumType(e)) throw new Fail('Add: enum PostStatus { DRAFT PUBLISHED ARCHIVED }');
        const values = e.getValues().map((v) => v.name).sort().join(',');
        if (values !== 'ARCHIVED,DRAFT,PUBLISHED') throw new Fail(`PostStatus has the values ${values}; it should have DRAFT, PUBLISHED, ARCHIVED.`);
        expectFieldType(schema, 'Post', 'status', 'PostStatus!', 'use the enum');
      });
      await t.test('CreatePostInput is an input type with title, body, authorId', () => {
        const i = schema.getType('CreatePostInput');
        if (!i) throw new Fail('Add: input CreatePostInput { title: String! body: String! authorId: ID! }');
        if (!isInputObjectType(i)) throw new Fail('CreatePostInput must be declared with the keyword "input", not "type".');
        const f = i.getFields();
        for (const [name, type] of [['title', 'String!'], ['body', 'String!'], ['authorId', 'ID!']]) {
          if (!f[name]) throw new Fail(`CreatePostInput is missing the field ${name}.`);
          if (String(f[name].type) !== type) throw new Fail(`CreatePostInput.${name} should be ${type}, but it is ${f[name].type}.`);
        }
      });
      await t.test('Mutation.createPost(input: CreatePostInput!): Post!', () => {
        expectFieldType(schema, 'Mutation', 'createPost', 'Post!');
        const arg = schema.getMutationType().getFields().createPost.args.find((a) => a.name === 'input');
        if (!arg || String(arg.type) !== 'CreatePostInput!') throw new Fail('createPost needs one argument: input: CreatePostInput!');
      });
      await t.test('createPost inserts a DRAFT post and returns it', async () => {
        const s = h.build();
        const r = await s.run('mutation { createPost(input: { title: "Hello", body: "World", authorId: "2" }) { id title status likes } }');
        expect.noErrors(r);
        expect.data(r, { createPost: { id: '6', title: 'Hello', status: 'DRAFT', likes: 0 } }, "db.posts.insert({ ...input, status: 'DRAFT', likes: 0 })");
        const all = await s.run('{ posts { title } }');
        expect.ok(all.body?.data?.posts?.length === 6, 'After createPost, posts should have 6 items (the new post was not saved).');
      });
    },
  },

  // ---------------------------------------------------------------- errors
  'graphql-error': {
    tryIt: [
      { title: 'Good input', query: 'mutation {\n  createPost(input: { title: "Hello", body: "Hi", authorId: "1" }) { id title }\n}' },
      { title: 'Author does not exist', query: 'mutation {\n  createPost(input: { title: "Hello", body: "Hi", authorId: "99" }) { id title }\n}' },
      { title: 'Empty title', query: 'mutation {\n  createPost(input: { title: "   ", body: "Hi", authorId: "1" }) { id title }\n}' },
    ],
    check: async (t, h) => {
      const s = h.build();
      await t.test('A good input creates the post', async () => {
        const r = await s.run('mutation { createPost(input: { title: "Hello", body: "Hi", authorId: "1" }) { id title } }');
        expect.noErrors(r);
        expect.data(r, { createPost: { id: '6', title: 'Hello' } });
      });
      await t.test('Unknown author -> 200, NOT_FOUND "Author not found", path ["createPost"], data null', async () => {
        const r = await s.run('mutation { createPost(input: { title: "Hello", body: "Hi", authorId: "99" }) { id } }');
        expect.status(r, 200, 'Resolver errors are always 200 in GraphQL.');
        const e = expect.error(r, { code: 'NOT_FOUND', message: 'Author not found', path: ['createPost'] });
        expect.ok(e, '');
        expect.ok(r.body.data === null, `data should be null (createPost returns Post!, so the null bubbles up to data). It is ${JSON.stringify(r.body.data)}.`);
      });
      await t.test('Empty title -> BAD_USER_INPUT "Title must not be empty" with field "title"', async () => {
        const r = await s.run('mutation { createPost(input: { title: "   ", body: "Hi", authorId: "1" }) { id } }');
        const e = expect.error(r, { code: 'BAD_USER_INPUT', message: 'Title must not be empty' });
        expect.ok(e.extensions?.field === 'title', `extensions.field should be "title", but it is ${JSON.stringify(e.extensions?.field)}.`);
      });
      await t.test('Nothing is saved when there is an error', async () => {
        const s2 = h.build();
        await s2.run('mutation { createPost(input: { title: "X", body: "Hi", authorId: "99" }) { id } }');
        await s2.run('mutation { createPost(input: { title: "  ", body: "Hi", authorId: "1" }) { id } }');
        const all = await s2.run('{ posts { id } }');
        expect.ok(all.body?.data?.posts?.length === 5, `After two failed createPost calls there should still be 5 posts, but there are ${all.body?.data?.posts?.length}. Throw BEFORE you insert.`);
      });
    },
  },

  'error-masking': {
    tryIt: [
      { title: 'Publish a draft (post 4): works', query: 'mutation { publishPost(id: "4") { id title status } }' },
      { title: 'Post does not exist (99)', query: 'mutation { publishPost(id: "99") { id } }' },
      { title: 'Archived post (5)', query: 'mutation { publishPost(id: "5") { id } }' },
      { title: 'SMTP fails (post 3): must stay hidden', query: 'mutation { publishPost(id: "3") { id } }' },
    ],
    check: async (t, h) => {
      const s = h.build();
      await t.test('Publishing a draft works', async () => {
        const r = await s.run('mutation { publishPost(id: "4") { id status } }');
        expect.noErrors(r);
        expect.data(r, { publishPost: { id: '4', status: 'PUBLISHED' } });
      });
      await t.test('Unknown post -> client sees "Post not found" with code NOT_FOUND', async () => {
        const r = await s.run('mutation { publishPost(id: "99") { id } }');
        expect.error(r, { code: 'NOT_FOUND', message: 'Post not found' });
      });
      await t.test('Archived post -> client sees "Cannot publish an archived post" with code BAD_USER_INPUT', async () => {
        const r = await s.run('mutation { publishPost(id: "5") { id } }');
        expect.error(r, { code: 'BAD_USER_INPUT', message: 'Cannot publish an archived post' });
      });
      await t.test('The SMTP error stays masked ("Unexpected error.", no secrets)', async () => {
        const r = await s.run('mutation { publishPost(id: "3") { id } }');
        const text = JSON.stringify(r.body);
        if (/SMTP|10\.0\.0\.5|password/i.test(text)) throw new Fail('The client can see the internal SMTP message! Keep notifySubscribers throwing a plain Error so it is masked.');
        expect.error(r, { code: 'INTERNAL_SERVER_ERROR', message: 'Unexpected error.' });
      });
    },
  },

  'partial-failure': {
    tryIt: [{ title: 'Posts with ratings', query: '{\n  posts {\n    id\n    title\n    rating\n  }\n}' }],
    check: async (t, h) => {
      const s = h.build();
      const r = await s.run('{ posts { id title rating } }');
      await t.test('HTTP status is 200', () => expect.status(r, 200));
      await t.test('data is NOT null: all 5 posts come back', () => {
        const posts = r.body?.data?.posts;
        if (!Array.isArray(posts)) {
          throw new Fail(`data is ${JSON.stringify(r.body?.data)}. One failing rating removed everything. Which "!" forces the null to move up?`);
        }
        expect.ok(posts.length === 5, `posts should have 5 items, but has ${posts.length}.`);
      });
      await t.test('Post 2 has rating null, the others keep their rating', () => {
        const posts = r.body?.data?.posts ?? [];
        expect.ok(posts[1] && posts[1].rating === null, `posts[1].rating should be null, but it is ${JSON.stringify(posts[1]?.rating)}.`);
        expect.ok(posts[0]?.rating === 4.5 && posts[2]?.rating === 4.8, 'posts[0].rating should be 4.5 and posts[2].rating 4.8.');
      });
      await t.test('There is exactly 1 error, with path ["posts", 1, "rating"]', () => {
        const errs = errorList(r);
        expect.ok(errs.length === 1, `Expected 1 error, but got ${errs.length}.`);
        expect.ok(JSON.stringify(errs[0].path) === JSON.stringify(['posts', 1, 'rating']), `The error path is ${JSON.stringify(errs[0].path)}.`);
      });
    },
  },

  'null-bubbling': {
    tryIt: [{ title: 'Posts with authors', query: '{\n  posts {\n    id\n    title\n    author { name }\n  }\n}' }],
    check: async (t, h) => {
      await t.test('Post.author is still User! (non-null)', () => {
        expectFieldType(h.first.schema, 'Post', 'author', 'User!', 'the product team wants it non-null');
      });
      const r = await h.build().run('{ posts { id title author { name } } }');
      await t.test('posts is a list of 5 items (not null)', () => {
        const posts = r.body?.data?.posts;
        if (!Array.isArray(posts)) throw new Fail(`data is ${JSON.stringify(r.body?.data)}. The null still bubbles up to the top.`);
        expect.ok(posts.length === 5, `posts should have 5 items, but has ${posts.length}.`);
      });
      await t.test('Only post 3 (index 2) is null', () => {
        const posts = r.body?.data?.posts ?? [];
        expect.ok(posts[2] === null, `posts[2] should be null, but it is ${JSON.stringify(posts[2])}.`);
        expect.ok(posts[0]?.author?.name === 'Bob Kumar' && posts[4]?.title === 'Old news', 'The other posts should be complete.');
      });
      await t.test('The error path is ["posts", 2, "author"]', () => {
        const errs = errorList(r);
        expect.ok(errs.length === 1 && JSON.stringify(errs[0].path) === JSON.stringify(['posts', 2, 'author']), `Expected 1 error with path ["posts",2,"author"], got ${JSON.stringify(errs.map((e) => e.path))}.`);
      });
    },
  },

  // ---------------------------------------------------------------- performance
  'n-plus-one': {
    names: ['tripsForAuthors'],
    tryIt: [{ title: 'posts { title author { name } }', query: POSTS_AUTHORS_QUERY }],
    check: async (t, h) => {
      const s = h.build();
      const r = await s.run(POSTS_AUTHORS_QUERY);
      await t.test('Post.author returns the right author', () => {
        expect.noErrors(r, 'Add Post.author: (post, _, { db }) => db.users.findById(post.authorId)');
        expect.data(r, { posts: POSTS_WITH_AUTHORS });
      });
      await t.test('tripsForAuthors matches the real number of DB calls', () => {
        const n = s.mod.tripsForAuthors;
        expect.ok(n === r.trips.length, `You wrote tripsForAuthors = ${n}, but the query made ${r.trips.length} DB calls:\n${tripsText(r)}`);
      });
    },
  },

  dataloader: {
    tryIt: [{ title: 'posts { title author { name } }', query: POSTS_AUTHORS_QUERY }],
    check: async (t, h) => {
      const r = await h.build().run(POSTS_AUTHORS_QUERY);
      await t.test('Authors are correct (and in the right order)', () => {
        expect.noErrors(r);
        expect.data(r, { posts: POSTS_WITH_AUTHORS }, 'The batch function must return users in the SAME order as ids: ids.map(id => rows.find(u => u.id === id) ?? null)');
      });
      await t.test('At most 2 DB calls (1 for posts + 1 batch for users)', () => {
        expect.ok(r.trips.length <= 2, `The query made ${r.trips.length} DB calls:\n${tripsText(r)}\n  Use context.loaders.userById.load(post.authorId) in Post.author.`);
      });
      await freshLoaderCheck(t, h, 'userById');
    },
  },

  // ---------------------------------------------------------------- API design
  pagination: {
    tryIt: [
      { title: 'Page 1 (first: 2)', query: '{\n  postsConnection(first: 2) {\n    totalCount\n    edges { cursor node { id title } }\n    pageInfo { hasNextPage endCursor }\n  }\n}' },
      { title: 'Page 2 (after the cursor of post 2)', query: `{\n  postsConnection(first: 2, after: "${toCursor('2')}") {\n    edges { cursor node { id title } }\n    pageInfo { hasNextPage endCursor }\n  }\n}` },
    ],
    check: async (t, h) => {
      const s = h.build();
      const page = (first, after) => s.run(`query($first: Int!, $after: String) { postsConnection(first: $first, after: $after) { totalCount edges { cursor node { id } } pageInfo { hasNextPage endCursor } } }`, { variables: { first, after } });
      const ids = (r) => r.body?.data?.postsConnection?.edges?.map((e) => e.node.id);
      let p1;
      await t.test('Page 1 (first: 2): posts 1 and 2, hasNextPage true, totalCount 5', async () => {
        p1 = await page(2);
        expect.noErrors(p1);
        expect.equal(ids(p1), ['1', '2'], 'node ids');
        const c = p1.body.data.postsConnection;
        expect.ok(c.pageInfo.hasNextPage === true, `hasNextPage should be true, it is ${c.pageInfo.hasNextPage}.`);
        expect.ok(c.totalCount === 5, `totalCount should be 5, it is ${c.totalCount}.`);
        expect.ok(c.pageInfo.endCursor === toCursor('2'), `endCursor should be the cursor of the last edge (toCursor("2") = ${toCursor('2')}), it is ${JSON.stringify(c.pageInfo.endCursor)}.`);
        expect.ok(c.edges[0].cursor === toCursor('1'), 'Each edge cursor should be toCursor(post.id).');
      });
      await t.test('Page 2 (after endCursor): posts 3 and 4, hasNextPage true', async () => {
        const r = await page(2, toCursor('2'));
        expect.noErrors(r);
        expect.equal(ids(r), ['3', '4'], 'node ids');
        expect.ok(r.body.data.postsConnection.pageInfo.hasNextPage === true, 'hasNextPage should be true.');
      });
      await t.test('Last page: only post 5, hasNextPage false', async () => {
        const r = await page(2, toCursor('4'));
        expect.noErrors(r);
        expect.equal(ids(r), ['5'], 'node ids');
        const pi = r.body.data.postsConnection.pageInfo;
        expect.ok(pi.hasNextPage === false, `hasNextPage should be false on the last page, it is ${pi.hasNextPage}.`);
        expect.ok(pi.endCursor === toCursor('5'), 'endCursor should be the cursor of post 5.');
      });
      await t.test('first: 50 and first: 0 are rejected with BAD_USER_INPUT', async () => {
        expect.error(await page(50), { code: 'BAD_USER_INPUT' });
        expect.error(await page(0), { code: 'BAD_USER_INPUT' });
      });
    },
  },

  auth: {
    auth: true,
    tryIt: [
      { title: 'As Bob: everybody\'s email', query: '{\n  users { name email }\n}', headers: { authorization: 'Bearer token-bob' } },
      { title: 'Not logged in: me', query: '{ me { name } }' },
      { title: 'As Bob: delete user 3', query: 'mutation { deleteUser(id: "3") }', headers: { authorization: 'Bearer token-bob' } },
    ],
    check: async (t, h) => {
      const bob = { authorization: 'Bearer token-bob' };
      const alice = { authorization: 'Bearer token-alice' };
      await t.test('me without a token -> UNAUTHENTICATED', async () => {
        expect.error(await h.build().run('{ me { name } }'), { code: 'UNAUTHENTICATED' });
      });
      await t.test('me as Bob -> Bob', async () => {
        const r = await h.build().run('{ me { name } }', { headers: bob });
        expect.noErrors(r);
        expect.data(r, { me: { name: 'Bob Kumar' } });
      });
      await t.test('Bob sees only his own email; FORBIDDEN for the other two', async () => {
        const r = await h.build().run('{ users { name email } }', { headers: bob });
        expect.status(r, 200);
        expect.data(r, { users: [
          { name: 'Alice Smith', email: null },
          { name: 'Bob Kumar', email: 'bob@example.com' },
          { name: 'Chen Li', email: null },
        ] }, 'Throw FORBIDDEN in User.email when currentUser.id !== user.id and the role is not ADMIN.');
        const codes = errorList(r).map((e) => e.extensions?.code);
        expect.ok(codes.length === 2 && codes.every((c) => c === 'FORBIDDEN'), `Expected 2 FORBIDDEN errors, got ${JSON.stringify(codes)}.`);
      });
      await t.test('Alice (ADMIN) sees all emails', async () => {
        const r = await h.build().run('{ users { email } }', { headers: alice });
        expect.noErrors(r);
        expect.data(r, { users: [{ email: 'alice@example.com' }, { email: 'bob@example.com' }, { email: 'chen@example.com' }] });
      });
      await t.test('Not logged in: email -> UNAUTHENTICATED', async () => {
        expect.error(await h.build().run('{ users { email } }'), { code: 'UNAUTHENTICATED' });
      });
      await t.test('deleteUser: no token -> UNAUTHENTICATED, Bob -> FORBIDDEN (nothing deleted)', async () => {
        const s = h.build();
        expect.error(await s.run('mutation { deleteUser(id: "3") }'), { code: 'UNAUTHENTICATED' });
        expect.error(await s.run('mutation { deleteUser(id: "3") }', { headers: bob }), { code: 'FORBIDDEN' });
        const left = await s.run('{ users { name } }');
        expect.ok(left.body?.data?.users?.length === 3, 'A user was deleted even though the caller was not an ADMIN! Check the role BEFORE deleting.');
      });
      await t.test('deleteUser as Alice (ADMIN) -> true', async () => {
        const r = await h.build().run('mutation { deleteUser(id: "3") }', { headers: alice });
        expect.noErrors(r);
        expect.data(r, { deleteUser: true });
      });
    },
  },

  // ---------------------------------------------------------------- final
  'final-jobs-board': {
    tryIt: [
      { title: 'Jobs with companies', query: '{\n  jobs {\n    title\n    type\n    company { name city }\n  }\n}' },
      { title: 'Apply', query: 'mutation {\n  applyToJob(input: { jobId: "3", candidateName: "Asha", email: "asha@example.com" }) {\n    id status job { title }\n  }\n}' },
      { title: 'Apply to a job that does not exist', query: 'mutation {\n  applyToJob(input: { jobId: "99", candidateName: "Asha", email: "asha@example.com" }) { id }\n}' },
    ],
    check: async (t, h) => {
      const { schema } = h.first;
      await t.test('Schema: enums JobType and ApplicationStatus, input ApplyInput, Mutation.applyToJob', () => {
        const jt = schema.getType('JobType');
        if (!jt || !isEnumType(jt)) throw new Fail('Add enum JobType { FULL_TIME PART_TIME CONTRACT INTERNSHIP }');
        const as = schema.getType('ApplicationStatus');
        if (!as || !isEnumType(as)) throw new Fail('Add enum ApplicationStatus { APPLIED INTERVIEW OFFER REJECTED }');
        const ai = schema.getType('ApplyInput');
        if (!ai || !isInputObjectType(ai)) throw new Fail('Add input ApplyInput { jobId: ID! candidateName: String! email: String! }');
        expectFieldType(schema, 'Mutation', 'applyToJob', 'Application!');
        expectFieldType(schema, 'Job', 'type', 'JobType!');
        expectFieldType(schema, 'Job', 'company', 'Company!');
      });
      const s = h.build();
      const r = await s.run('{ jobs { title type company { name } } }');
      await t.test('jobs { title type company { name } } is correct', () => {
        expect.noErrors(r);
        expect.data(r, { jobs: [
          { title: 'Backend Engineer (Node.js)', type: 'FULL_TIME', company: { name: 'Globex' } },
          { title: 'Frontend Engineer (React)', type: 'FULL_TIME', company: { name: 'Acme Corp' } },
          { title: 'GraphQL Consultant', type: 'CONTRACT', company: { name: 'Initech' } },
          { title: 'Full-stack Intern', type: 'INTERNSHIP', company: { name: 'Acme Corp' } },
        ] });
      });
      await t.test('...with at most 2 DB calls (DataLoader for Job.company)', () => {
        expect.ok(r.trips.length <= 2, `It made ${r.trips.length} DB calls:\n${tripsText(r)}`);
      });
      await freshLoaderCheck(t, h, 'companyById');
      await t.test('jobs(type: CONTRACT) filters by type', async () => {
        const x = await s.run('{ jobs(type: CONTRACT) { title } }');
        expect.noErrors(x);
        expect.data(x, { jobs: [{ title: 'GraphQL Consultant' }] });
      });
      await t.test('job(id: "99") is null', async () => {
        const x = await s.run('{ job(id: "99") { title } }');
        expect.noErrors(x);
        expect.data(x, { job: null });
      });
      await t.test('companies { name jobs { title } } is correct', async () => {
        const x = await s.run('{ companies { name jobs { title } } }');
        expect.noErrors(x);
        expect.data(x, { companies: [
          { name: 'Acme Corp', jobs: [{ title: 'Frontend Engineer (React)' }, { title: 'Full-stack Intern' }] },
          { name: 'Globex', jobs: [{ title: 'Backend Engineer (Node.js)' }] },
          { name: 'Initech', jobs: [{ title: 'GraphQL Consultant' }] },
        ] });
      });
      await t.test('applyToJob creates an APPLIED application, visible in job.applications', async () => {
        const s2 = h.build();
        const x = await s2.run('mutation { applyToJob(input: { jobId: "3", candidateName: "Asha", email: "asha@example.com" }) { id candidateName status job { title } } }');
        expect.noErrors(x);
        expect.data(x, { applyToJob: { id: '2', candidateName: 'Asha', status: 'APPLIED', job: { title: 'GraphQL Consultant' } } });
        const y = await s2.run('{ job(id: "3") { applications { candidateName } } }');
        expect.noErrors(y);
        expect.data(y, { job: { applications: [{ candidateName: 'Asha' }] } });
      });
      await t.test('Unknown job -> NOT_FOUND "Job not found", data null', async () => {
        const x = await h.build().run('mutation { applyToJob(input: { jobId: "99", candidateName: "Asha", email: "asha@example.com" }) { id } }');
        expect.error(x, { code: 'NOT_FOUND', message: 'Job not found', path: ['applyToJob'] });
        expect.ok(x.body.data === null, 'data should be null (applyToJob returns Application!).');
      });
      await t.test('Email without @ -> BAD_USER_INPUT "Invalid email"', async () => {
        const x = await h.build().run('mutation { applyToJob(input: { jobId: "1", candidateName: "Asha", email: "asha.example.com" }) { id } }');
        expect.error(x, { code: 'BAD_USER_INPUT', message: 'Invalid email' });
      });
    },
  },
};
