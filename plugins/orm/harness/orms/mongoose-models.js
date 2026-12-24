// Mongoose (ODM) models. Mongo is a document database, so we model it the Mongo way:
// - profile is EMBEDDED in the user (1-1, always read together)
// - posts REFERENCE their author (1-n, a user can have many posts)
// - tags are an array of strings inside the post (n-m without a join table)
// - comments are their own collection and reference post + author
import mongoose from 'mongoose';
const { Schema } = mongoose;

const profileSchema = new Schema({ bio: { type: String, maxlength: 200 } }, { _id: false });

const userSchema = new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  name: { type: String, required: [true, 'name is required'], minlength: 2 },
  role: { type: String, enum: ['USER', 'ADMIN'], default: 'USER' },
  city: String,
  balance: { type: Number, default: 0, min: [0, 'balance cannot be negative'] },
  profile: profileSchema,
  createdAt: { type: Date, default: Date.now },
});

const postSchema = new Schema({
  title: { type: String, required: true },
  content: { type: String, default: '' },
  published: { type: Boolean, default: false },
  views: { type: Number, default: 0 },
  author: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  tags: [String],
  createdAt: { type: Date, default: Date.now },
});

const commentSchema = new Schema({
  text: { type: String, required: true },
  post: { type: Schema.Types.ObjectId, ref: 'Post', required: true, index: true },
  author: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  createdAt: { type: Date, default: Date.now },
});

export const User = mongoose.model('User', userSchema);
export const Post = mongoose.model('Post', postSchema);
export const Comment = mongoose.model('Comment', commentSchema);
