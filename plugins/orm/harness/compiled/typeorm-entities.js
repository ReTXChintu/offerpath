var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __decorateClass = (decorators, target, key, kind) => {
  var result = kind > 1 ? void 0 : kind ? __getOwnPropDesc(target, key) : target;
  for (var i = decorators.length - 1, decorator; i >= 0; i--)
    if (decorator = decorators[i])
      result = (kind ? decorator(target, key, result) : decorator(result)) || result;
  if (kind && result) __defProp(target, key, result);
  return result;
};
import "reflect-metadata";
import typeorm from "typeorm";
const { Entity, PrimaryGeneratedColumn, Column, OneToOne, OneToMany, ManyToOne, ManyToMany, JoinColumn, JoinTable } = typeorm;
let User = class {
  id;
  email;
  name;
  role;
  city;
  balance;
  createdAt;
  profile;
  posts;
  comments;
};
__decorateClass([
  PrimaryGeneratedColumn()
], User.prototype, "id", 2);
__decorateClass([
  Column("text", { unique: true })
], User.prototype, "email", 2);
__decorateClass([
  Column("text")
], User.prototype, "name", 2);
__decorateClass([
  Column("text", { default: "USER" })
], User.prototype, "role", 2);
__decorateClass([
  Column("text")
], User.prototype, "city", 2);
__decorateClass([
  Column("integer", { default: 0 })
], User.prototype, "balance", 2);
__decorateClass([
  Column("text", { name: "created_at", insert: false, update: false, select: true })
], User.prototype, "createdAt", 2);
__decorateClass([
  OneToOne(() => Profile, (p) => p.user)
], User.prototype, "profile", 2);
__decorateClass([
  OneToMany(() => Post, (p) => p.author)
], User.prototype, "posts", 2);
__decorateClass([
  OneToMany(() => Comment, (c) => c.author)
], User.prototype, "comments", 2);
User = __decorateClass([
  Entity("users")
], User);
let Profile = class {
  id;
  bio;
  userId;
  user;
};
__decorateClass([
  PrimaryGeneratedColumn()
], Profile.prototype, "id", 2);
__decorateClass([
  Column("text")
], Profile.prototype, "bio", 2);
__decorateClass([
  Column("integer", { name: "user_id" })
], Profile.prototype, "userId", 2);
__decorateClass([
  OneToOne(() => User, (u) => u.profile, { onDelete: "CASCADE" }),
  JoinColumn({ name: "user_id" })
], Profile.prototype, "user", 2);
Profile = __decorateClass([
  Entity("profiles")
], Profile);
let Post = class {
  id;
  title;
  content;
  published;
  views;
  authorId;
  createdAt;
  author;
  tags;
  comments;
};
__decorateClass([
  PrimaryGeneratedColumn()
], Post.prototype, "id", 2);
__decorateClass([
  Column("text")
], Post.prototype, "title", 2);
__decorateClass([
  Column("text", { default: "" })
], Post.prototype, "content", 2);
__decorateClass([
  Column("boolean", { default: false })
], Post.prototype, "published", 2);
__decorateClass([
  Column("integer", { default: 0 })
], Post.prototype, "views", 2);
__decorateClass([
  Column("integer", { name: "author_id" })
], Post.prototype, "authorId", 2);
__decorateClass([
  Column("text", { name: "created_at", insert: false, update: false })
], Post.prototype, "createdAt", 2);
__decorateClass([
  ManyToOne(() => User, (u) => u.posts, { onDelete: "CASCADE" }),
  JoinColumn({ name: "author_id" })
], Post.prototype, "author", 2);
__decorateClass([
  ManyToMany(() => Tag, (t) => t.posts),
  JoinTable({
    name: "post_tags",
    joinColumn: { name: "post_id", referencedColumnName: "id" },
    inverseJoinColumn: { name: "tag_id", referencedColumnName: "id" }
  })
], Post.prototype, "tags", 2);
__decorateClass([
  OneToMany(() => Comment, (c) => c.post)
], Post.prototype, "comments", 2);
Post = __decorateClass([
  Entity("posts")
], Post);
let Tag = class {
  id;
  name;
  posts;
};
__decorateClass([
  PrimaryGeneratedColumn()
], Tag.prototype, "id", 2);
__decorateClass([
  Column("text", { unique: true })
], Tag.prototype, "name", 2);
__decorateClass([
  ManyToMany(() => Post, (p) => p.tags)
], Tag.prototype, "posts", 2);
Tag = __decorateClass([
  Entity("tags")
], Tag);
let Comment = class {
  id;
  text;
  postId;
  authorId;
  createdAt;
  post;
  author;
};
__decorateClass([
  PrimaryGeneratedColumn()
], Comment.prototype, "id", 2);
__decorateClass([
  Column("text")
], Comment.prototype, "text", 2);
__decorateClass([
  Column("integer", { name: "post_id" })
], Comment.prototype, "postId", 2);
__decorateClass([
  Column("integer", { name: "author_id" })
], Comment.prototype, "authorId", 2);
__decorateClass([
  Column("text", { name: "created_at", insert: false, update: false })
], Comment.prototype, "createdAt", 2);
__decorateClass([
  ManyToOne(() => Post, (p) => p.comments, { onDelete: "CASCADE" }),
  JoinColumn({ name: "post_id" })
], Comment.prototype, "post", 2);
__decorateClass([
  ManyToOne(() => User, (u) => u.comments, { onDelete: "CASCADE" }),
  JoinColumn({ name: "author_id" })
], Comment.prototype, "author", 2);
Comment = __decorateClass([
  Entity("comments")
], Comment);
export {
  Comment,
  Post,
  Profile,
  Tag,
  User
};
