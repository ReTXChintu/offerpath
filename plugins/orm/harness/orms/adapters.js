// Each adapter opens a client on a fresh copy of the seeded database and
// returns the variables the learner's code can use, plus a teardown.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { PRISMA_TEMPLATE, SQL_TEMPLATE, BUILD, fwd } from '../paths.js';
import * as seed from '../seed-data.js';

function oneLine(s) { return String(s).replace(/\s+/g, ' ').trim(); }

export const adapters = {
  async prisma({ dbPath, log }) {
    fs.copyFileSync(PRISMA_TEMPLATE, dbPath);
    const { PrismaClient, Prisma } = await import('@prisma/client');
    const prisma = new PrismaClient({ datasourceUrl: 'file:' + fwd(dbPath), log: [{ emit: 'event', level: 'query' }] });
    prisma.$on('query', (e) => log(oneLine(e.query) + (e.params && e.params !== '[]' ? `   -- params ${e.params}` : '')));
    await prisma.$connect();
    return { args: { prisma, Prisma }, teardown: () => prisma.$disconnect() };
  },

  async drizzle({ dbPath, log }) {
    fs.copyFileSync(SQL_TEMPLATE, dbPath);
    const { default: Database } = await import('better-sqlite3');
    const { drizzle } = await import('drizzle-orm/better-sqlite3');
    const ops = await import('drizzle-orm');
    const schema = await import('./drizzle-schema.js');
    const sqlite = new Database(dbPath);
    sqlite.pragma('foreign_keys = ON');
    const db = drizzle(sqlite, { schema, logger: { logQuery: (q, params) => log(oneLine(q) + (params?.length ? `   -- params ${JSON.stringify(params)}` : '')) } });
    const { users, profiles, posts, tags, postTags, comments } = schema;
    const { eq, ne, and, or, not, gt, gte, lt, lte, like, inArray, isNull, isNotNull, desc, asc, count, sum, avg, sql } = ops;
    return {
      args: { db, users, profiles, posts, tags, postTags, comments, eq, ne, and, or, not, gt, gte, lt, lte, like, inArray, isNull, isNotNull, desc, asc, count, sum, avg, sql },
      teardown: () => sqlite.close(),
    };
  },

  async typeorm({ dbPath, log }) {
    fs.copyFileSync(SQL_TEMPLATE, dbPath);
    await import('reflect-metadata');
    const { default: typeorm } = await import('typeorm');
    const entities = await import(pathToFileURL(path.join(BUILD, 'typeorm-entities.js')).href);
    const { User, Profile, Post, Tag, Comment } = entities;
    const logger = {
      logQuery: (q, p) => log(oneLine(q) + (p?.length ? `   -- params ${JSON.stringify(p)}` : '')),
      logQueryError: (err, q) => log('ERROR in: ' + oneLine(q)),
      logQuerySlow: () => {}, logSchemaBuild: () => {}, logMigration: () => {}, log: () => {},
    };
    const dataSource = new typeorm.DataSource({
      type: 'better-sqlite3', database: dbPath, entities: [User, Profile, Post, Tag, Comment],
      synchronize: false, logging: true, logger,
    });
    await dataSource.initialize();
    const { In, Like, MoreThan, MoreThanOrEqual, LessThan, Not, IsNull, Between } = typeorm;
    return {
      args: { dataSource, User, Profile, Post, Tag, Comment, In, Like, MoreThan, MoreThanOrEqual, LessThan, Not, IsNull, Between },
      teardown: () => dataSource.destroy(),
    };
  },

  async sequelize({ dbPath, log }) {
    fs.copyFileSync(SQL_TEMPLATE, dbPath);
    const { Sequelize, Op, DataTypes } = await import('sequelize');
    const { defineModels } = await import('./sequelize-models.js');
    const sequelize = new Sequelize({ dialect: 'sqlite', storage: dbPath, logQueryParameters: true, logging: (s) => log(oneLine(String(s).replace(/^Executing \([^)]*\):\s*/, ''))) });
    const models = defineModels(sequelize);
    await sequelize.authenticate();
    log.reset();
    return {
      args: { sequelize, models, Op, DataTypes, ...models },
      teardown: () => sequelize.close(),
    };
  },

  async mongoose({ mongoUri, log, runId }) {
    if (!mongoUri) throw new Error('MongoDB (in-memory) is not ready. Wait a few seconds and run again.');
    const { default: mongoose } = await import('mongoose');
    const { User, Post, Comment } = await import('./mongoose-models.js');
    const conv = (x, d = 0) => {
      if (x && x._bsontype === 'ObjectId') return `ObjectId('${x.toHexString()}')`;
      if (x instanceof Date) return x.toISOString();
      if (d > 6 || x === null || typeof x !== 'object') return x;
      if (x.constructor?.name === 'ClientSession') return '<session>';
      if (Array.isArray(x)) return x.map((y) => conv(y, d + 1));
      return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, conv(y, d + 1)]));
    };
    const fmt = (v) => JSON.stringify(conv(v)).replace(/"(ObjectId\('[0-9a-f]+'\))"/g, '$1');
    mongoose.set('debug', (coll, method, ...args) => log(`db.${coll}.${method}(${args.map((a) => { try { return fmt(a); } catch { return '…'; } }).filter((s) => s !== undefined).join(', ')})`));
    await mongoose.connect(mongoUri, { dbName: 'run_' + runId, serverSelectionTimeoutMS: 4000 });
    await seedMongo({ User, Post, Comment, mongoose });
    log.reset();
    return {
      args: { mongoose, User, Post, Comment },
      teardown: async () => { await mongoose.connection.dropDatabase().catch(() => {}); await mongoose.disconnect(); },
    };
  },
};

// Deterministic ObjectIds so results are easy to read: users a0…01, posts b0…01, comments c0…01
export const oid = (prefix, n) => prefix + String(n).padStart(23, '0');

async function seedMongo({ User, Post, Comment, mongoose }) {
  const { Types } = mongoose;
  const id = (p, n) => new Types.ObjectId(oid(p, n));
  const tagName = Object.fromEntries(seed.tags.map((t) => [t.id, t.name]));
  const prof = Object.fromEntries(seed.profiles.map((p) => [p.userId, { bio: p.bio }]));
  await User.collection.insertMany(seed.users.map((u) => ({
    _id: id('a', u.id), email: u.email, name: u.name, role: u.role, city: u.city, balance: u.balance,
    ...(prof[u.id] ? { profile: prof[u.id] } : {}), createdAt: new Date(u.createdAt), __v: 0,
  })));
  await Post.collection.insertMany(seed.posts.map((p) => ({
    _id: id('b', p.id), title: p.title, content: p.content, published: p.published, views: p.views,
    author: id('a', p.authorId), tags: seed.postTags.filter(([pid]) => pid === p.id).map(([, t]) => tagName[t]),
    createdAt: new Date(p.createdAt), __v: 0,
  })));
  await Comment.collection.insertMany(seed.comments.map((c) => ({
    _id: id('c', c.id), text: c.text, post: id('b', c.postId), author: id('a', c.authorId), createdAt: new Date(c.createdAt), __v: 0,
  })));
  await Promise.all([User.createIndexes(), Post.createIndexes(), Comment.createIndexes()]);
}
