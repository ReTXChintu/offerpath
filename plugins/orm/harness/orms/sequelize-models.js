// Sequelize models and associations (same tables as Drizzle and TypeORM).
import { DataTypes } from 'sequelize';

export function defineModels(sequelize) {
  const opts = { underscored: true, timestamps: false };

  const User = sequelize.define('User', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    email: { type: DataTypes.STRING, allowNull: false, unique: true, validate: { isEmail: true } },
    name: { type: DataTypes.STRING, allowNull: false },
    role: { type: DataTypes.STRING, allowNull: false, defaultValue: 'USER' },
    city: { type: DataTypes.STRING, allowNull: false },
    balance: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    createdAt: { type: DataTypes.STRING, field: 'created_at', defaultValue: () => new Date().toISOString() },
  }, { ...opts, tableName: 'users' });

  const Profile = sequelize.define('Profile', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    bio: { type: DataTypes.STRING, allowNull: false },
  }, { ...opts, tableName: 'profiles' });

  const Post = sequelize.define('Post', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    title: { type: DataTypes.STRING, allowNull: false },
    content: { type: DataTypes.STRING, allowNull: false, defaultValue: '' },
    published: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    views: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    createdAt: { type: DataTypes.STRING, field: 'created_at', defaultValue: () => new Date().toISOString() },
  }, { ...opts, tableName: 'posts' });

  const Tag = sequelize.define('Tag', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: DataTypes.STRING, allowNull: false, unique: true },
  }, { ...opts, tableName: 'tags' });

  const PostTag = sequelize.define('PostTag', {
    postId: { type: DataTypes.INTEGER, primaryKey: true, field: 'post_id' },
    tagId: { type: DataTypes.INTEGER, primaryKey: true, field: 'tag_id' },
  }, { ...opts, tableName: 'post_tags' });

  const Comment = sequelize.define('Comment', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    text: { type: DataTypes.STRING, allowNull: false },
    createdAt: { type: DataTypes.STRING, field: 'created_at', defaultValue: () => new Date().toISOString() },
  }, { ...opts, tableName: 'comments' });

  // Associations: hasOne / hasMany / belongsTo / belongsToMany
  User.hasOne(Profile, { foreignKey: 'userId', as: 'profile' });
  Profile.belongsTo(User, { foreignKey: 'userId', as: 'user' });
  User.hasMany(Post, { foreignKey: 'authorId', as: 'posts' });
  Post.belongsTo(User, { foreignKey: 'authorId', as: 'author' });
  Post.belongsToMany(Tag, { through: PostTag, foreignKey: 'postId', otherKey: 'tagId', as: 'tags' });
  Tag.belongsToMany(Post, { through: PostTag, foreignKey: 'tagId', otherKey: 'postId', as: 'posts' });
  Post.hasMany(Comment, { foreignKey: 'postId', as: 'comments' });
  Comment.belongsTo(Post, { foreignKey: 'postId', as: 'post' });
  User.hasMany(Comment, { foreignKey: 'authorId', as: 'comments' });
  Comment.belongsTo(User, { foreignKey: 'authorId', as: 'author' });

  return { User, Profile, Post, Tag, PostTag, Comment };
}
