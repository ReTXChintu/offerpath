# Interview prep

A prep gets you ready for one real interview (Grow → Interview prep, on the
desktop, the web app and the phone). It holds:

- **How you fit this job**: six short parts, each under 100 words, written by
  AI from the job description and your CV:
  - the skills the job asks for;
  - which of them you have;
  - which are missing;
  - whether your work overlaps (strong, some, none);
  - whether your domain overlaps;
  - the areas to look into before the interview.
- **About the company**: what it does, products and clients, size and stage,
  tech and how they work, why it fits you (for "why us"), what to check
  before the interview, and questions to ask them. There is no web search,
  so the brief comes from the posting and what Claude already knows. It says
  how much that is (well known, partly known, or little known), and it never
  invents facts.
- **Introduction and HR questions**, shown first:
  - introduce yourself;
  - walk through your most relevant project, and a second one;
  - why you're switching, and why this company;
  - why they should hire you;
  - strengths and a weakness, and where you see yourself;
  - salary, and notice period;
  - your questions for them.

  Key points come from your CV and from your own saved application answers
  (notice period, salary and so on). They never make up a number or a reason.
  **Write again** on the company panel rewrites the brief and these questions.
- **Learn first**: every skill the job description names, as lessons in
  learning order, marked "new to you" or "refresh" against your CV.
  - **One technology per lesson:** React and Next.js, or MongoDB and SQL, are
    separate lessons. A job that involves databases also gets a lesson on ORMs
    and ODMs (Prisma, TypeORM, Mongoose).
  - **Grouped by area:** Languages, Frontend, Backend, Databases, APIs, Cloud
    and DevOps, Testing, AI, and Architecture, each with its own progress.
  - **"List again" keeps your progress:**
    - a lesson that stays keeps its content, learned mark and questions;
    - a lesson that is split passes its learned mark to each part, and each of
      its questions, answered or not, to the part it is about;
    - an old lesson that matches nothing stays at the end while it holds
      progress. The list
  comes with the prep. A lesson is written when you open it, and covers:
  - what it is, and why this job needs it;
  - the key ideas, and a worked example (with a little code when it helps);
  - how interviewers ask about it, and your own angle on it;
  - the pitfalls, a quick self-check with answers, and what to read next.

  Mark each lesson learned, then practise its questions. On the phone, a
  lesson you've opened also reads offline.

  **Read in depth** opens the lesson's technology in Learn, such as Node.js
  for "Node.js and Express.js", and adds it to your technologies if it isn't
  there yet. A topic Learn has no technology for, such as "Automated
  testing", becomes a technology of its own, and Learn writes its concepts.
  On the phone, it lists the concepts, and each opens its concept page.
- **Practice in sections**, in this order:
  1. introduction and HR;
  2. one section per lesson, in the same order;
  3. a mixed round with the plan's own questions.

  A lesson's section is written with the lesson: 6 questions, easy to hard,
  ending with a design or trade-off question. Where your CV shows the topic,
  one question is about how you used it. **More questions** adds up to 10 per
  section. "Read the lesson" and "Practise this topic" link each lesson to its
  section.
- **A plan**: what to expect, focus areas by priority, and a day-by-day schedule
  up to the interview.
- **Likely questions**: practise each one, typed or spoken, and AI grades your
  answer against the key points.
  - **Speak**: Offerpath records your answer and writes it down with your
    OpenAI key (`POST /interview-preps/speech/transcribe`). The question's
    words and common tech terms help it spell names right. The audio isn't
    kept. Without a key it falls back to Windows voice typing (Win+H) on the
    desktop, or the browser's speech recognition. The phone uses its own
    dictation.
  - **Show the answer**: shows what a strong answer covers, without grading.
  - Every grade goes **line by line**: your words that are wrong, contradict
    each other or are imprecise, why, and what to say instead. It also gives
    **a stronger answer**: yours, rewritten with every fix, about 45 seconds
    when spoken. Wrong facts lower the score even when the key points are
    covered, and a key point that is itself wrong is corrected, never
    credited. Grading uses the larger Claude model, or the larger OpenAI
    model on the fallback key.
  - The grader sees your CV. It never counts a point as missed when that point
    assumes experience you don't have, such as foreign clients or other time
    zones, and it never suggests you claim it.
- **Mock interviews**, **live practice** and **practice call** (see
  `mock-interview.md`, `live-practice.md` and `practice-call.md`). "Practise on
  a call" opens a practice call for this prep: a friend asks on WhatsApp or
  Teams, and you get feedback on your own answers after you give them.

AI runs on your laptop's Claude when Offerpath is open there, otherwise on your
own OpenAI key if you saved one (Settings → AI). Without either, the prep waits
and starts by itself when the laptop comes online.

## Preps made for you

Every interview recorded on an application gets a prep by itself, within a few
seconds of the application syncing. The API does this (`AutoPrepService`).

The prep takes:

- the **company, role and date** from the application and its interview;
- your **CV** from your synced profile;
- the **job description**:
  - from the **invite email**, when the email has one;
  - otherwise from **the job Offerpath applied to** (its description,
    responsibilities, requirements and skills).

The prep page shows where the description came from.

Interviews come from two places:

- you record one on the application ("Got an interview call");
- the inbox check finds an invite in Gmail. When the email gives an exact
  date and time, the interview is recorded for you, along with its mode,
  round and sender. The inbox check also copies the job description, word for
  word, when the email contains one. It never writes one itself.

Each interview is linked to its prep once:

- A prep you made by hand for the same company within a day of the interview
  becomes that interview's prep, so you don't get a second one.
- A prep you delete is not made again.
- When the interview moves, its prep moves with it.
- A job description that arrives later by email replaces the posting's, but
  only while you haven't practised any question yet. A description you typed
  yourself is never replaced.

An interview with no job description and no listed skills gets no prep.

## The fit

The fit is written just after the plan, and again whenever the job description
or the CV changes. Use **Compare again** on the prep page to rewrite it. A fit
that couldn't be written (no AI available) is tried again when the laptop comes
online, at most once an hour.
