import mongoose from 'mongoose';

export function defineCourse(conn) {
  const courseSchema = new mongoose.Schema({
    title: String,
    price: Number,
    level: String,
    slug: String,
  });
  return mongoose.model('Course', courseSchema);
}
