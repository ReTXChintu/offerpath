---
id: mongoose
title: Mongoose models, populate and lean
order: 9
minutes: 16
interviewWeight: 2
topics: [mongodb, mongoose, populate, lean, middleware, odm]
---

## concept
Mongoose is an ODM (object document mapper) on top of the driver: schemas, validation, defaults, middleware and `populate`. The ORM plugin covers more of it; here are the parts interviews ask about. In these steps your functions get `conn`, a Mongoose connection to this run's database. Register models on it (`conn.model(...)`), not on the global `mongoose`.

## step model-validation
title: A schema with validation, defaults and middleware
kind: code
lang: javascript
check: script
minutes: 6

### concept
A schema describes the fields, their types and rules:

```js
import mongoose from 'mongoose';

const courseSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, minlength: 3 },
    price: { type: Number, required: true, min: 0 },
    level: { type: String, enum: ['beginner', 'advanced'], default: 'beginner' },
  },
  { timestamps: true },            // adds createdAt and updatedAt
);

courseSchema.pre('save', function () {
  // `this` is the document; use a normal function, not an arrow
  this.slug = this.title.toLowerCase().replace(/\s+/g, '-');
});

const Course = conn.model('Course', courseSchema);   // collection: courses
```

- Validation runs on `save()` / `create()`. A failure throws a `ValidationError` whose `errors` object has one entry per bad field.
- Update queries (`updateOne`, `findOneAndUpdate`) skip validators unless you pass `runValidators: true`. A classic surprise.
- **Middleware** (hooks) run before or after `save`, `validate`, `find`, `deleteOne` and others: hashing a password, setting a slug, logging.

### interview
In Mongoose I define a schema with types, required fields, min and max, enums and defaults, and timestamps for createdAt and updatedAt. Validation runs on save and create, and on updates only with runValidators, which people often forget. I use pre and post middleware for things like slugs or password hashing, with a normal function so this is the document.

### task
Write `defineCourse(conn)`. It registers and returns a model `Course` **on `conn`** with:

- `title`: string, required, trimmed, at least 3 characters;
- `price`: number, required, 0 or more;
- `level`: one of `beginner`, `intermediate`, `advanced`, default `beginner`;
- `slug`: set **before every save** from the title: lower case, spaces replaced by `-` (`'Intro to MongoDB'` → `'intro-to-mongodb'`);
- `createdAt` and `updatedAt` added automatically.

### hints
1. Each rule is an option on its field: required, trim, a minimum length, a minimum value, enum and default. Timestamps are a schema option.
2. Add a pre save hook with a normal function that builds the slug from this.title, and create the model with conn.model, not the global mongoose.

## step populate-lean
title: populate (without N+1) and lean()
kind: code
lang: javascript
check: script
minutes: 6

### concept
With a reference (`ref`), `populate` replaces the id with the referenced document:

```js
const orderSchema = new Schema({ userId: { type: Schema.Types.ObjectId, ref: 'Customer' }, total: Number });

const orders = await Order.find().sort({ createdAt: -1 }).limit(20)
  .populate('userId', 'name email')     // only these fields of the user
  .lean();                              // plain objects, not Mongoose documents
```

How it works: Mongoose runs **two queries**: the orders, then **one** query for all their users (`_id: { $in: [...] }`), and joins them **in your app**. That's fine. What is not fine is fetching each user yourself in a loop: **N+1 queries** (1 for the orders, then 1 per order).

`populate` vs `$lookup`: `populate` is extra queries made by Mongoose; `$lookup` joins **inside the database** in one aggregation, can filter and group the joined data, and works without Mongoose.

**`lean()`** returns plain JavaScript objects instead of Mongoose documents: much less memory and faster, which is what you want for read-only API responses. You lose document methods (`save`), getters, virtuals and change tracking.

### interview
populate replaces a referenced id with the document by running one extra query with $in per populated path and merging in the app, which is fine; fetching each reference in a loop is the N+1 problem. $lookup does the join inside the database in one pipeline. For read-only responses I add lean, which returns plain objects and saves a lot of memory and time, since I don't need save, virtuals or change tracking there.

### task
The models are written for you. Write `recentOrders(conn, n)`. It returns the `n` newest orders (by `createdAt`) as **plain objects** with `total`, `status`, `createdAt` and `userId` populated with **only** the user's `name` and `email` (and `_id`):

```js
{ _id, total, status, createdAt, userId: { _id, name, email } }
```

It must use **2 queries** in all, whatever `n` is.

### hints
1. One query for the orders, sorted newest first and limited, selecting the fields you need, then let populate fetch all users at once.
2. Populate the userId path with just name and email, and finish the query with lean so you get plain objects.

## step lean-predict
title: What does lean() give you?
kind: predict
minutes: 2
answer: 3

### concept
A Mongoose document is a class instance with change tracking, getters and setters, virtuals and methods like `save()`. `lean()` skips building it and hands you the plain object the driver decoded.

### interview
lean returns plain objects without Mongoose's document machinery, so reads are faster and use less memory, but there are no save or other document methods, no virtuals or getters unless a plugin adds them, and no change tracking.

### task
```js
const user = await User.findById(id).lean();
user.name = 'New name';
await user.save();
```

What happens?

### choices
1. The name is saved, as without lean
2. Nothing is saved, but no error either
3. The name is saved, but updatedAt is not changed
4. It throws: user.save is not a function

### why
With `lean()` the result is a plain object, so it has no `save` method. To change it, use `User.updateOne({ _id: id }, { $set: { name } })`, or load it without lean.
