---
id: access
title: "Access control: roles, attributes, objects"
order: 9
minutes: 19
interviewWeight: 3
topics: [authorization, rbac, abac, object level authorization, idor, mass assignment]
---

## step whose-invoice
title: Change the id in the URL
kind: code
lang: javascript
check: script
minutes: 9

### concept
The most common serious bug in APIs needs no tool: sign in, open `/invoices/1041`, and change it to `/invoices/1042`. The API checks **that** you are signed in, and not **whose** invoice it is. It has several names: IDOR (insecure direct object reference), or **BOLA** (broken object level authorization), number one in the OWASP API Top 10.

The surest place for the check is the **query** itself:

```js
// two steps, and the second one can be forgotten
const photo = await photos.findById(id);
if (photo.ownerId !== user.id) return notFound();

// one step: somebody else's photo can't even be loaded
const photo = await photos.findOne({ id, ownerId: user.id });
```

Random ids (UUIDs) instead of 1041 make guessing harder. They are **not** a check: ids are in links, logs and screenshots.

Its little sister is **mass assignment**: `Object.assign(photo, req.body)`. The form has two fields, but the request can have any: `"ownerId": "me"`, `"role": "admin"`, `"paid": true`. Take the fields you **allow**, never "everything except".

### interview
Object-level authorization means that for every id from the client I check that this user may use this object. I put the owner or tenant into the query, so a foreign object is simply not found, and answer 404. UUIDs are no protection. For updates I pick the allowed fields explicitly, because otherwise a client can set the owner or the status: that is mass assignment.

### task
`createApp({ currentUser, invoices })` has all three holes. `currentUser(req)` gives `{ id }` or `null` (then answer 401; this part works). `invoices` has the async functions `find(filter)` (a list), `findOne(filter)` (one or `null`) and `update(id, changes)` (the changed invoice). A filter is an object such as `{ id, ownerId }`.

- `GET /invoices` lists only the caller's invoices, also when the address has `?ownerId=…`;
- `GET /invoices/:id` and `PATCH /invoices/:id` answer **404** for an invoice of somebody else, exactly like for one that doesn't exist;
- `PATCH` changes only `note` and `reference`. Other fields in the body are ignored.

### hints
1. In which of the three handlers does the caller's own id play a role? In none of them.
2. The filter can hold the id and the owner at the same time. Then there is no second step to forget.
3. For the update, load the invoice through that filter first. Then build a new object with the allowed fields that are in the body.

### why
`paid: true` in the body did nothing, and the answer for a foreign invoice is the same as for number 9999. A good habit for your tests: every route with an id gets one test with **another** user's id.

## step policy
title: One place that decides
kind: code
lang: javascript
check: script
minutes: 10

### concept
"Editors may edit" is a **role** rule (RBAC, role-based access control). It is simple and easy to audit, and it runs out quickly: *editors may edit documents of their own company, unless they are archived.* These are **attributes** of the user, the object and the moment: **ABAC**.

Real systems mix them: the role gives the broad permission, attributes narrow it down. (When rights follow relations, such as "a member of a group that may see the folder", it is called ReBAC. Google Drive is the example.)

Three rules matter more than the letters:

1. **One function decides.** `if (user.role === 'admin' || …)` in forty handlers can't be reviewed or tested. `can(user, action, document)` can.
2. **Deny by default.** An unknown role, an unknown action, a missing attribute: no.
3. **The tenant first.** In software for many companies, "is it the same company?" comes before every other question. An admin is an admin of *one* company.

Hiding a button in the user interface is a kindness, not a check. The server decides.

### interview
I keep authorization in one place, a function or a policy layer such as can(user, action, resource), with deny as the default. Roles give the coarse permissions, attributes like tenant, owner and status refine them. The tenant check comes first and also binds admins. That way I can test the rules as a table, and a new handler can't invent its own.

### task
Write `can(user, action, doc)`. It returns `true` or `false` and never throws. A user is `{ id, tenantId, role, suspended }`, a document `{ tenantId, ownerId, status }` with the status `draft`, `published` or `archived`.

- Nobody gets anything in another tenant, and a `suspended` user gets nothing at all.
- **viewer**: may `read` published documents.
- **editor**: like a viewer; also `read` archived documents and every draft of the tenant, and `edit` drafts and published ones. May `delete` only their **own drafts**.
- **admin**: may `read`, `edit`, `delete` and `publish` everything in the tenant, but nobody can `edit` an archived document.
- Everything else, also an unknown role or action, or no user: `false`.

### hints
1. Start with the questions that end it for everybody: is there a user and a document, are they of the same tenant, is the user suspended, is it an edit of something archived?
2. After that each role is a small set of rules. Think of a table: for a role and an action, a condition about the document.
3. The last line of the function says no. Only what a rule allows comes earlier. Beware of names that every object has, such as "constructor", if you look roles up in a plain object.

### why
The checks went through the whole table, all roles, actions and states. You can do that in your own tests too, because there is one function to ask.
