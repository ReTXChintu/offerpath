// The ORM dependency pack's build step, run by scripts/playgrounds/build-packs.mjs
// inside the pack folder after `npm ci`, with the pinned Node:
//   1. prisma generate (the client and its query engine for this OS)
//   2. the two seeded template databases in pack-data/
//   3. the mongod binary for the in-memory MongoDB, in pack-data/mongodb-binaries
// Ported from the playground's scripts/setup.js.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const HARNESS = path.join(ROOT, 'harness');
const DATA = path.join(ROOT, 'pack-data');
const fwd = (p) => p.replace(/\\/g, '/');
const PRISMA_CLI = path.join(ROOT, 'node_modules', 'prisma', 'build', 'index.js');
const PRISMA_TEMPLATE = path.join(DATA, 'template-prisma.db');
const SQL_TEMPLATE = path.join(DATA, 'template-sql.db');
const schema = path.join(HARNESS, 'prisma', 'schema.prisma');
const seed = await import(pathToFileURL(path.join(HARNESS, 'seed-data.js')).href);
const step = (s) => console.log(`[orm pack] ${s}`);
fs.mkdirSync(DATA, { recursive: true });

const env = {
  ...process.env,
  DATABASE_URL: 'file:' + fwd(PRISMA_TEMPLATE),
  PRISMA_HIDE_UPDATE_MESSAGE: '1',
};
step('prisma generate');
execFileSync(process.execPath, [PRISMA_CLI, 'generate', '--schema', schema], {
  cwd: ROOT,
  env,
  stdio: 'inherit',
});
step('prisma db push -> pack-data/template-prisma.db');
execFileSync(process.execPath, [PRISMA_CLI, 'db', 'push', '--skip-generate', '--schema', schema], {
  cwd: ROOT,
  env,
  stdio: 'inherit',
});

const { PrismaClient } = await import('@prisma/client');
const prisma = new PrismaClient({ datasourceUrl: 'file:' + fwd(PRISMA_TEMPLATE) });
for (const u of seed.users)
  await prisma.user.create({ data: { ...u, createdAt: new Date(u.createdAt) } });
for (const p of seed.profiles) await prisma.profile.create({ data: p });
for (const t of seed.tags) await prisma.tag.create({ data: t });
for (const p of seed.posts) {
  const tagIds = seed.postTags.filter(([pid]) => pid === p.id).map(([, id]) => ({ id }));
  await prisma.post.create({
    data: { ...p, createdAt: new Date(p.createdAt), tags: { connect: tagIds } },
  });
}
for (const c of seed.comments)
  await prisma.comment.create({ data: { ...c, createdAt: new Date(c.createdAt) } });
await prisma.$disconnect();
step('seeded the Prisma template');

const { default: Database } = await import('better-sqlite3');
fs.rmSync(SQL_TEMPLATE, { force: true });
const db = new Database(SQL_TEMPLATE);
db.exec(fs.readFileSync(path.join(HARNESS, 'schema.sql'), 'utf8'));
const ins = (sql, rows) => {
  const st = db.prepare(sql);
  for (const r of rows) st.run(r);
};
db.transaction(() => {
  ins(
    'INSERT INTO users (id,email,name,role,city,balance,created_at) VALUES (@id,@email,@name,@role,@city,@balance,@createdAt)',
    seed.users,
  );
  ins('INSERT INTO profiles (id,bio,user_id) VALUES (@id,@bio,@userId)', seed.profiles);
  ins(
    'INSERT INTO posts (id,title,content,published,views,author_id,created_at) VALUES (@id,@title,@content,@published,@views,@authorId,@createdAt)',
    seed.posts.map((p) => ({ ...p, published: p.published ? 1 : 0 })),
  );
  ins('INSERT INTO tags (id,name) VALUES (@id,@name)', seed.tags);
  ins('INSERT INTO post_tags (post_id,tag_id) VALUES (?,?)', seed.postTags);
  ins(
    'INSERT INTO comments (id,text,post_id,author_id,created_at) VALUES (@id,@text,@postId,@authorId,@createdAt)',
    seed.comments,
  );
})();
db.close();
step('seeded the SQL template (Drizzle, TypeORM, Sequelize)');

// The mongod binary goes into the pack, so the first Mongoose lesson needs no download.
const binaries = path.join(DATA, 'mongodb-binaries');
fs.mkdirSync(binaries, { recursive: true });
process.env.MONGOMS_DOWNLOAD_DIR = binaries;
const { MongoBinary } = await import('mongodb-memory-server');
const found = await MongoBinary.getPath();
const name = path.basename(found);
if (path.dirname(path.resolve(found)) !== path.resolve(binaries))
  fs.copyFileSync(found, path.join(binaries, name));
step(`mongod in pack-data/mongodb-binaries/${name}`);
