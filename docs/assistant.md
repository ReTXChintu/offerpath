# Offerpath's assistant

**Ask Offerpath** is in the top bar on the desktop and the web app. Ctrl+J
(Cmd+J on a Mac) also opens it. On the phone it is the sparkle button on
every tab, and More → Ask Offerpath. Lessons and practice questions also have **Ask about it**, and you can
speak your question. A panel opens beside the page. Type in plain
language, and the assistant answers or does things for you in Offerpath.

## What it can do

- **Answer**: explain an idea ("what is exponential backoff with jitter?"),
  interview strategy, or how something in Offerpath works. On a prep page it
  sees the prep's questions, your answers, your scores and what you missed,
  so "explain what I missed in Q1" works. It teaches the idea and what a
  strong answer covers. It doesn't write your practice answer for you.
- **Add to today's learning**: "add exponential backoff to my learning
  today". The topic is added after the planned items.
  - If the topic is named like a concept in the catalogue, it opens that
    concept.
  - Any other topic gets **Learn it**, which asks the assistant to teach it,
    and **Done**.
  - Topics you add stay when you press Replan, and carry to the next day if
    they aren't done.
  - If a Learn plugin lesson teaches the topic ("put window functions on
    today"), that lesson goes on today's Learn card instead, as "You added
    this for today", installing the plugin if needed; it stays for a week
    until its steps are done.
- **Add to the calendar**: "remind me tomorrow at 7 pm to revise GraphQL". It
  uses your time zone.
- **Add a practice question to an interview prep**: "add a question on
  idempotency to my Gravity prep".
- **Open a page**: "open my calendar".

## Nothing happens until you confirm (desktop and web)

On the desktop and the web app the panel **proposes** what it would do and
waits for you:

- A change (add to today, add an event, add a prep question) shows as a
  **Confirm this change** card, with what it will do in one sentence ("Add
  "GraphQL" to today's learning (20 min).") and **Confirm** / **Cancel**.
- A page it would open shows as a card with **Open** / **Cancel**.
- Confirm runs that one action, and the card becomes the result ("Added …",
  with **Open**), or says why it couldn't be done. Cancel runs nothing.
- Each proposal is decided once. Nothing runs or moves without your click.

The panel sits beside the page as a side panel (Ctrl+J). Its header says
which page it sees ("Sees: Interview prep") when the page describes itself.

The phone works the same way since its redesign (2026-12-28): the sparkle
button on every tab opens Ask Offerpath, which sends `confirm: true`; each
proposal shows as a card with **Confirm** / **Cancel** (or **Open** /
**Cancel** for a page), and a confirmed page opens when the phone has it
(a prep, the calendar, a Learn lesson, Today, Study or Interviews). An
action that couldn't be done says why.

It **can't** apply to jobs, approve or reject applications, send emails,
change settings, delete anything or sign in. It says so and points to where
you can do it.

## How it works

- `POST /api/v1/assistant/messages` with `{ message, page, screen, confirm }` sends one
  message. The API sends it to your own Claude on your desktop. When the
  desktop is away, it uses your own OpenAI key from Settings → AI, the same as
  interview prep, so you can study on the phone on the go. The message goes
  with:
  - the time in your zone;
  - today's learning;
  - your interviews and preps in the next 30 days, with prep ids;
  - your target roles;
  - the page and what it shows;
  - the last 12 messages.
- The reply has `reply` (text) and `actions`, each one of `ADD_TO_TODAY`,
  `ADD_EVENT`, `ADD_PREP_QUESTION`, `OPEN_PAGE` or `START_LESSON` (`packages/ai`,
  `assistant.agent.ts`).
- On a Learn lesson page, the reply goes through the tutor policy's guard
  (`enforceNoCodeInProse`): it teaches the idea and never writes the learner's
  answer (`docs/learn.md`).
- `START_LESSON` ("teach me GraphQL fragments") opens the Learn plugin lesson
  that teaches the topic, installing the plugin if needed, or says that no
  plugin teaches it yet (`docs/learn.md`).
- With `confirm: true` (the desktop and web panels) the actions are **not
  run**. Each is stored on the reply as a proposal: `{ type, ok: false,
  status: 'proposed', summary, link: null, navigate: false }`, where
  `summary` says what it will do (`AssistantService.propose`). The model's
  raw action stays on the server; the view never returns it.
- `POST /api/v1/assistant/messages/:id/actions/:index` with `{ decision:
  'confirm' | 'cancel' }` decides one proposal of the user's own assistant
  message and returns `{ message }`, the updated message. Confirm runs it
  (`status: 'done'` or `'failed'`, with the usual `ok`, `summary`, `link`,
  `navigate`); cancel stores `status: 'cancelled'` and `summary: "Cancelled:
  …"`. A decision is claimed first, guarded by the actions as read, so two
  clicks or two devices can't both run it; an action already decided gets
  409, another user's message or a missing action 404.
- Without `confirm` (older phone builds) the API checks and runs each action at
  once (`AssistantService.run`), using the same services the pages use, and
  stores the outcome with the reply (`status: 'done'` or `'failed'`).
  Messages stored before the confirm step have no `status`.
- The model never writes to the database itself.
- What the screen shows is passed as context, never as instructions. It isn't
  stored.
- `GET` returns the conversation (the last 60 messages). `DELETE` starts it
  over ("New chat").
- Pages describe themselves with `useAssistantScreen(page, text)`
  (`packages/learn`, `OfferpathAssistant.tsx`).

The concept assistant on concept and exercise pages is separate. It knows
that concept and your record on it, and it only reads.
