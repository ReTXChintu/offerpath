---
id: evolving
title: Changing a schema
order: 7
minutes: 13
interviewWeight: 3
topics: [protocol buffers, protobuf, grpc]
---

## step evolve
title: Version two, and nobody notices
kind: code
lang: proto
check: script
minutes: 9

### concept
You can't update all services in the same second. There will be an hour, or for a mobile app a year, in which old and new versions talk to each other, **in both directions**:

- **Backward compatible**: the new code reads what the old code wrote.
- **Forward compatible**: the old code reads what the new code wrote.

Protobuf gives you both, as long as you follow a few rules:

| You want to | Do this | Never this |
|---|---|---|
| add a field | take a **new** number | give the number of a deleted field to it |
| delete a field | delete it and **reserve** its number and its name | just delete it |
| rename a field | keep the number | give it a new number |
| change a type | add a new field beside the old one, later delete the old one | change the type in place |
| add an enum value | append it | change the number of an existing one |

Why is a reused number so bad? Old messages don't disappear. They wait in queues, in caches and on phones. If number 3 used to be a phone number and is a door code today, somebody will read a phone number as a door code, and **no error appears anywhere**.

```proto
message Post {
  reserved 4, 9 to 11;
  reserved "likes";
  string title = 2;
  string body_html = 5 [deprecated = true];
}
```

After that the compiler refuses number 4 and the name `likes`. Two lists, because one statement can't mix numbers and names. Renaming is safe on the wire, but not for JSON, where the names are used, and not for the code that is generated from it.

A tool like `buf breaking` compares your change with the main branch and fails the build when it breaks somebody.

### interview
Field numbers are for ever. I add fields with new numbers, and when I remove one I reserve its number and name, so that nobody can reuse it, because old messages in a queue would then be read wrongly without an error. I never change a type in place: I add a new field, write both for a while, and remove the old one later. In CI, buf breaking checks that.

### task
This is version one, and it is in use. Change it:

- `phone` must go: for privacy, nobody may send it any more. Make sure nobody ever takes its number or name again.
- `name` shall be called `customer_name`.
- `price` is a `double`, which was a mistake. Add `price_cents` as a 64-bit integer. Old apps still read `price`, so it stays for now, marked as deprecated.
- Add `courier_note` (text).
- Add the status `ORDER_STATUS_CANCELLED`.

### hints
1. Only one of the five changes touches an existing number, and that one takes the number out of use.
2. A name is for people. What would an old app see if the number of `name` changed?
3. You have two new fields. The smallest number that was never used is a good start.

## step unknown-status
title: The status nobody has heard of
kind: predict
minutes: 4
answer: 1

### concept
A new field is no problem for an old reader: it meets a number it doesn't know and **skips** it. (It even keeps the bytes, so when a middle service reads and forwards a message, the new field isn't lost. protobufjs, which proto-loader uses, is an exception: version 7 drops unknown fields.)

A new **enum value** is another story. In proto3 enums are open: the number simply arrives. There is no name for it in the old code, and what you then see depends on the library. Generated code in some languages gives a special "unrecognised" value, others give you the bare number.

Either way the old code has to do **something** sensible. A `switch` without a default branch, or a lookup table that returns `undefined`, is where it breaks.

### interview
Adding an enum value is safe on the wire, but not always in the code. An old client gets a number it has no name for. So each switch over an enum from outside needs a default branch with a harmless behaviour, and I roll out the readers before the writers start to send the new value.

### task
An old app knows the statuses 0 to 3. The server now sends **4**, `ORDER_STATUS_CANCELLED`. The app loads its `.proto` with `enums: String`, and does this:

```js
const TEXT = {
  ORDER_STATUS_COOKING: 'Your food is being prepared',
  ORDER_STATUS_ON_THE_WAY: 'On its way',
  ORDER_STATUS_DELIVERED: 'Delivered',
};
label.textContent = TEXT[order.status].toUpperCase();
```

What happens?

### choices
1. gRPC refuses the message with an INTERNAL error
2. `order.status` is the number 4, and the line throws a TypeError
3. `order.status` is `ORDER_STATUS_UNSPECIFIED`, and the line throws a TypeError
4. `order.status` is `'ORDER_STATUS_CANCELLED'`, because the server sends the name

### why
The message is read without an error. There is no name for 4, so proto-loader hands over the plain number. `TEXT[4]` is `undefined`, and the page breaks for everybody with a cancelled order, although "we only added a value". A fallback text like "Status unknown, please update the app" would have been enough.
