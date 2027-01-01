---
id: protobuf
title: Protocol Buffers
order: 6
minutes: 31
interviewWeight: 3
topics: [protocol buffers, protobuf, grpc]
---

## step first-message
title: A schema for an order
kind: code
lang: proto
check: script
minutes: 9

### concept
With JSON, the shape of a message lives in your head, in a wiki, or in a validator on each side. With **Protocol Buffers** (protobuf) it lives in one `.proto` file, and both sides generate their code from it:

```proto
syntax = "proto3";

package blog.v1;

import "google/protobuf/timestamp.proto";

enum Visibility {
  VISIBILITY_UNSPECIFIED = 0;
  VISIBILITY_PUBLIC = 1;
}

message Post {
  string id = 1;
  Visibility visibility = 2;
  repeated string tags = 3;
  map<string, int32> reactions = 4;
  google.protobuf.Timestamp published_at = 5;

  oneof attachment {
    string image_url = 6;
    string video_url = 7;
  }
}
```

What to notice:

- **The numbers are the names.** On the wire there is no `id` and no `tags`, only 1 and 3. So a number must never change. Numbers 1 to 15 take one byte, so give them to the fields you use most.
- **`repeated`** is a list, **`map`** a dictionary, **`oneof`** means at most one of these.
- **An enum starts with 0**, and by convention 0 means "not specified". A missing value is read as 0, so 0 must not be a real state. The values carry the name of the enum in front, because all enums of a package share one namespace.
- **Names are `snake_case`.** JavaScript gets `publishedAt`.
- **The package has a version**, `v1`, for the day you need a second one.

For money use an integer in the smallest unit. A `double` can't hold 0.1 exactly.

### interview
A .proto file is a contract that both sides generate code from. Each field has a type, a name for people and a number for the wire. I keep numbers below 16 for the common fields, start each enum with an UNSPECIFIED value at 0, use int64 cents for money and google.protobuf.Timestamp for times, and I put a version in the package name.

### task
Write `orders.proto` with the package `shop.v1`:

- the enum `OrderStatus` with `ORDER_STATUS_UNSPECIFIED`, `ORDER_STATUS_COOKING`, `ORDER_STATUS_ON_THE_WAY` and `ORDER_STATUS_DELIVERED`;
- the message `OrderItem` with `sku` (text) and `quantity` (a whole number);
- the message `Order` with
  - `id` (text) and `status`,
  - `items`: a list of `OrderItem`,
  - `total_cents`: a whole number that may be very large,
  - `created_at`: a moment in time,
  - `labels`: a dictionary from text to text,
  - either `address` or `pickup_point` (both text), never both.

### hints
1. Go through the example from top to bottom: each thing you need is in there once, under another name.
2. 32 bits end at about 21 million euros in cents. There is a type with twice the bits.
3. The time type isn't built in. It needs an import, and its full name has the package in front.

## step by-hand
title: The bytes, by hand
kind: code
lang: javascript
check: script
minutes: 12

### concept
What makes protobuf small is easy to see once you have written it yourself. A message is a row of fields, and each field is a **tag** and a **value**:

```text
tag = (field number × 8) + wire type
```

| Wire type | For | The value is |
|---|---|---|
| 0 | int32, int64, uint32, bool, enum | a varint |
| 1 | fixed64, double | 8 bytes |
| 2 | string, bytes, a message inside | the length as a varint, then the bytes |
| 5 | fixed32, float | 4 bytes |

A **varint** writes small numbers in few bytes. Cut the number into groups of 7 bits, the **lowest group first**. Every byte except the last gets its highest bit set, which means "there is more". So 300 becomes:

```text
300 = 10 0101100        two groups of 7 bits
      0101100 | 1...    first the low group, with the "more" bit: 0xAC
      0000010           then the high group: 0x02
```

Two consequences for practice:

- A field whose value is the default (0, `""`, `false`) **isn't written at all**. The reader fills it in.
- The names are not in there. Without the `.proto` you can guess at the bytes, but you can't know what they mean. A JSON log you can read, this one you can't.

### interview
Each field on the wire is a tag, which is the field number and a wire type, and then the value. Integers are varints with seven bits per byte, strings have their length in front. Default values are left out. That is why field numbers must never change, why numbers up to 15 are cheaper, and why I need the schema to read a message.

### task
This is the message:

```proto
message Customer {
  uint32 id = 1;
  string name = 2;
  bool vip = 3;
  string note = 16;
}
```

Write

- `varint(n)`: the bytes of a whole number from 0 to 4,294,967,295, as an array of numbers;
- `encode({ id, name, vip, note })`: the message as a `Uint8Array` (or `Buffer`), with the fields in the order of their numbers. Leave out what has its default value or is missing.

Don't use protobufjs here. The checks use it to read what you wrote.

### hints
1. The last byte of a varint is the first one that is smaller than 128. Until then, write the lowest seven bits with the "more" bit, and go on with the rest.
2. JavaScript's bit operators work with **signed** 32-bit numbers. Near four billion that goes wrong, unless you use the shift that fills with zeros, or divide.
3. The length of a string is its length in bytes. And the tag is a varint as well: for field 16 it doesn't fit into one byte.

## step minus-one
title: How long is minus one?
kind: predict
minutes: 3
answer: 2

### concept
A varint drops leading zeros. A negative number has none: in two's complement the highest bits are all ones. And for compatibility between `int32` and `int64`, a negative `int32` is written as if it had **64 bits**. 64 bits in groups of 7 make ten bytes.

If a field is often negative, take `sint32` or `sint64`. They use **zigzag** encoding: 0, -1, 1, -2 become 0, 1, 2, 3, so small numbers stay small on both sides of zero. For numbers that are usually large (hashes, random ids), `fixed32` and `fixed64` are smaller and faster.

These types are different on the wire. You can't change `int32` into `sint32` later.

### interview
int32 and int64 are bad at negative numbers, each one takes ten bytes, because they are sign-extended to 64 bits. For values that are often negative I use sint32 with zigzag encoding, and for large random values fixed64. I decide that at the start, because the change is not compatible.

### task
```proto
message Move {
  int32 delta = 1;
}
```

How many bytes has the message `{ delta: -1 }`, together with its tag?

### choices
1. 2
2. 5
3. 11
4. None: a negative number can't be encoded

### why
One byte for the tag, and ten for the value: nine times `FF` and then `01`. With `sint32` it would be 2 bytes in total: `08 01`.

## step presence
title: Zero, or not said?
kind: code
lang: javascript
check: script
minutes: 7

### concept
In proto3 a normal field with its default value isn't sent. So when a `quantity` of 0 arrives, the reader sees exactly the same as when nobody set a quantity. For a **read** that is fine. For an **update** it is a trap: "set the quantity to 0" and "leave the quantity alone" look the same.

The keyword **`optional`** gives a field **presence**. Then the sender writes it also when it is 0, and the reader can ask whether it was there:

```proto
message UpdateProfile {
  string user_id = 1;
  optional string nickname = 2;   // "" means: delete it; missing means: keep it
}
```

With `@grpc/proto-loader` an `optional` field that wasn't sent is **not a property** of the object you get. A normal field always is, with its default.

Fields that are messages have presence anyway. `repeated` and `map` fields have none, and can't get it: an empty list and no list are the same. When it matters, wrap the list in a message, or use a **field mask**: an extra field with the names of what should change. Google's APIs do that in their updates.

### interview
In proto3 a scalar with its default value isn't on the wire, so the receiver can't tell 0 from "not set". For partial updates I mark fields as optional, which gives them presence, or I use a FieldMask when lists are involved.

### task
A kitchen changes items of an order with `UpdateItem`. Today a request that changes only the note also sets the quantity to 0.

- In `orders.proto`: give `quantity` and `note` presence.
- In `update.js`: `applyUpdate(item, update)` returns a **new** item with only those fields changed that were sent. A quantity of 0 and an empty note are values like any other.

`update` is the object as it comes out of gRPC.

### hints
1. One keyword in front of two lines is all the schema needs. The numbers stay.
2. A test for "truthy" throws away 0 and the empty text, and that is the mistake this step is about. Ask whether the property is there.
