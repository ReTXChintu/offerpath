import mongoose from 'mongoose';

export function defineCourse(conn) {
  const courseSchema = new mongoose.Schema(
    {
      title: { type: String, required: true, trim: true, minlength: 3 },
      price: { type: Number, required: true, min: 0 },
      level: {
        type: String,
        enum: ['beginner', 'intermediate', 'advanced'],
        default: 'beginner',
      },
      slug: String,
    },
    { timestamps: true },
  );
  courseSchema.pre('save', function () {
    this.slug = this.title.toLowerCase().replace(/\s+/g, '-');
  });
  return conn.model('Course', courseSchema);
}
