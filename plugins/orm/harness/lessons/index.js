import intro from './intro.js';
import prisma from './prisma.js';
import drizzle from './drizzle.js';
import typeorm from './typeorm.js';
import sequelize from './sequelize.js';
import mongoose from './mongoose.js';
import compare from './compare.js';

export const lessons = [...intro, ...prisma, ...drizzle, ...typeorm, ...sequelize, ...mongoose, ...compare];
const byId = new Map(lessons.map((l) => [l.id, l]));
export const getLesson = (id) => byId.get(id);

// Variables the learner's code can use, per ORM (shown above the editor).
export const scope = {
  prisma: 'prisma, Prisma',
  drizzle: 'db, users, profiles, posts, tags, postTags, comments, eq, ne, and, or, not, gt, gte, lt, lte, like, inArray, isNull, isNotNull, desc, asc, count, sum, avg, sql',
  typeorm: 'dataSource, User, Profile, Post, Tag, Comment, In, Like, MoreThan, MoreThanOrEqual, LessThan, Not, IsNull, Between',
  sequelize: 'sequelize, models, Op, DataTypes, User, Profile, Post, Tag, PostTag, Comment',
  mongoose: 'mongoose, User, Post, Comment',
  'prisma-schema': '(this editor holds a schema.prisma file, not JavaScript)',
};

export function publicLesson(l) {
  return {
    id: l.id, orm: l.orm, group: l.group, title: l.title, body: l.body, say: l.say, task: l.task,
    starter: l.starter, hint: l.hint, readOnly: !!l.readOnly, hasCheck: !!l.check, scope: scope[l.orm] || '',
  };
}
