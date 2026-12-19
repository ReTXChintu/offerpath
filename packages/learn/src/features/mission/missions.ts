import type { Mission } from './types';

/**
 * Ten missions from the user's own apps. `missions.test.ts` runs every
 * `firstTry` (must win bronze and miss silver) and `solution` (must win both).
 */
export const MISSIONS: Mission[] = [
  {
    id: 'spendlog-double-payment',
    app: 'SpendLog',
    title: 'The payment that came twice',
    minutes: 12,
    kind: 'BUILD',
    story:
      'You paid ₹450 for dinner. The bank sent an SMS, then an email. SpendLog counted both, and now says you spent ₹900.',
    task: 'Write `findRepeats(sms, emails)`. Return the `id` of every email whose `ref` and `amount` already came by SMS, in the order the emails arrived.',
    starter: 'function findRepeats(sms, emails) {\n  \n}\n',
    tests: [
      {
        name: 'Finds the dinner that came twice',
        code: `equal(findRepeats([{ id: 's1', ref: 'UPI88', amount: 450 }], [{ id: 'e1', ref: 'UPI88', amount: 450 }, { id: 'e2', ref: 'UPI91', amount: 120 }]), ['e1']);`,
      },
      {
        name: 'Same ref, other amount: not a repeat',
        code: `equal(findRepeats([{ id: 's1', ref: 'A', amount: 100 }], [{ id: 'e1', ref: 'A', amount: 101 }]), []);`,
      },
      {
        name: 'Keeps the order the emails arrived',
        code: `equal(findRepeats([{ id: 's1', ref: 'B', amount: 2 }, { id: 's2', ref: 'A', amount: 1 }], [{ id: 'e1', ref: 'A', amount: 1 }, { id: 'e2', ref: 'B', amount: 2 }]), ['e1', 'e2']);`,
      },
      { name: 'No messages at all', code: `equal(findRepeats([], []), []);` },
    ],
    silver: {
      goal: 'Two years of messages: 30,000 SMS and 30,000 emails, in under 1.5 seconds.',
      test: {
        name: '30,000 of each',
        setup: `var __sms = Array.from({ length: 30000 }, (_, i) => ({ id: 's' + i, ref: 'R' + i, amount: i % 900 }));
                var __emails = Array.from({ length: 30000 }, (_, i) => ({ id: 'e' + i, ref: 'R' + (i + 20000), amount: (i + 20000) % 900 }));`,
        code: `const r = findRepeats(__sms, __emails); equal(r.length, 10000); equal(r[0], 'e0');`,
        limitMs: 1500,
      },
    },
    hints: [
      'For each email you ask the same question: "have I seen this before?" How long does each answer take?',
      'Walk through the SMS once and note each one down somewhere you can look up instantly.',
      'Put `ref + "|" + amount` of every SMS in a `Set`, then filter the emails with `set.has(...)`.',
    ],
    concept: {
      name: 'Hash maps and sets',
      lesson:
        'A `Set` or `Map` answers "is it in here?" in about the same time whether it holds ten things or a million.\n\nComparing every email with every SMS is 30,000 × 30,000 = 900 million checks. Noting the SMS down first is 30,000 + 30,000. That trade, a little memory for a lot of time, is the most useful one in interviews.',
      interview:
        'Listen for "have we seen this before", "find the pair" or "count how many". They nearly always want a hash map.',
    },
    firstTry: `function findRepeats(sms, emails) {
  return emails.filter((e) => sms.some((s) => s.ref === e.ref && s.amount === e.amount)).map((e) => e.id);
}`,
    solution: `function findRepeats(sms, emails) {
  const seen = new Set(sms.map((s) => s.ref + '|' + s.amount));
  return emails.filter((e) => seen.has(e.ref + '|' + e.amount)).map((e) => e.id);
}`,
  },
  {
    id: 'campfire-wrong-episode',
    app: 'Campfire',
    title: 'Every button plays the last episode',
    minutes: 8,
    kind: 'FIX',
    story:
      'A friend opens a season with 8 episodes and presses episode 1. The finale starts. They press episode 3. The finale again.',
    task: 'Find out why and fix `makeButtons(episodes, play)`. Each button must play its own episode.',
    starter: `function makeButtons(episodes, play) {
  var buttons = [];
  for (var i = 0; i < episodes.length; i++) {
    var episode = episodes[i];
    buttons.push({
      label: 'Episode ' + (i + 1),
      press: function () {
        return play(episode, i + 1);
      },
    });
  }
  return buttons;
}
`,
    tests: [
      {
        name: 'Button 1 plays episode 1',
        code: `equal(makeButtons(['Pilot', 'Storm', 'Finale'], (e) => e)[0].press(), 'Pilot');`,
      },
      {
        name: 'Every button plays its own',
        code: `equal(makeButtons(['a', 'b', 'c'], (e) => e).map((b) => b.press()), ['a', 'b', 'c']);`,
      },
      {
        name: 'Labels stay right',
        code: `equal(makeButtons(['a', 'b'], (e) => e).map((b) => b.label), ['Episode 1', 'Episode 2']);`,
      },
    ],
    silver: {
      goal: 'The number passed to `play` must be right too: episode 1 says 1.',
      test: {
        name: 'Passes the right number',
        code: `equal(makeButtons(['a', 'b', 'c'], (e, n) => e + n).map((b) => b.press()), ['a1', 'b2', 'c3']);`,
      },
    },
    hints: [
      'When does the code inside `press` run: while the loop runs, or long after it?',
      'By the time someone presses, the loop is over. How many variables called `episode` are there: one, or one per button?',
      '`var` makes one variable for the whole function. `let` and `const` make a new one each time round the loop.',
    ],
    concept: {
      name: 'Closures',
      lesson:
        'A function remembers the **variables** around it, not the values they had when it was made.\n\n`var` gives the whole function one shared variable, so all buttons look at the same one, after the loop has finished with it. `let` and `const` make a fresh variable per round, so each button keeps its own.',
      interview:
        'A classic JavaScript question, usually with `setTimeout` in a loop. Say "all callbacks share one binding" and you have answered it.',
    },
    firstTry: `function makeButtons(episodes, play) {
  var buttons = [];
  for (var i = 0; i < episodes.length; i++) {
    const episode = episodes[i];
    buttons.push({ label: 'Episode ' + (i + 1), press: function () { return play(episode, i + 1); } });
  }
  return buttons;
}`,
    solution: `function makeButtons(episodes, play) {
  return episodes.map((episode, i) => ({
    label: 'Episode ' + (i + 1),
    press: () => play(episode, i + 1),
  }));
}`,
  },
  {
    id: 'trippin-free-time',
    app: 'Trippin',
    title: 'When are we actually free?',
    minutes: 14,
    kind: 'BUILD',
    story:
      'Six friends added plans to the same day in Goa, and they overlap. Someone asks: "So when is there time for the beach?"',
    task: 'Write `freeTime(plans, from, to)`. `plans` are `[start, end]` in minutes, in any order. Return the free `[start, end]` gaps between `from` and `to`.',
    starter: 'function freeTime(plans, from, to) {\n  \n}\n',
    tests: [
      {
        name: 'One plan in the middle',
        code: `equal(freeTime([[600, 660]], 540, 720), [[540, 600], [660, 720]]);`,
      },
      {
        name: 'Plans that overlap count once',
        code: `equal(freeTime([[600, 700], [650, 720]], 540, 780), [[540, 600], [720, 780]]);`,
      },
      {
        name: 'Plans in any order',
        code: `equal(freeTime([[700, 720], [540, 600]], 540, 720), [[600, 700]]);`,
      },
      { name: 'No plans: the whole day', code: `equal(freeTime([], 0, 60), [[0, 60]]);` },
      {
        name: 'Back to back leaves no gap',
        code: `equal(freeTime([[0, 30], [30, 60]], 0, 60), []);`,
      },
      {
        name: 'A short plan inside a long one',
        code: `equal(freeTime([[0, 50], [10, 20]], 0, 60), [[50, 60]]);`,
      },
    ],
    silver: {
      goal: '40,000 plans, in under 2 seconds.',
      test: {
        name: '40,000 plans',
        setup: `var __plans = Array.from({ length: 40000 }, (_, i) => { const k = (i * 7919) % 40000; return [k * 10, k * 10 + 5]; });`,
        code: `const r = freeTime(__plans, 0, 400000); equal(r.length, 40000); equal(r[0], [5, 10]);`,
        limitMs: 2000,
      },
    },
    hints: [
      'It is hard because the plans are in any order. What if they weren’t?',
      'Sort by start. Then walk through them and remember one number: until when is everyone busy?',
      'If the next plan starts after `busyUntil`, that is a gap. Then set `busyUntil = Math.max(busyUntil, end)`.',
    ],
    concept: {
      name: 'Merging intervals',
      lesson:
        'Sort by start time and everything that can overlap ends up next to each other. Then one walk with one number, "busy until", is enough.\n\nThe trap is a short plan inside a long one: take the **maximum** end, not the latest one you saw.',
      interview:
        'Meeting rooms, calendar bookings, "merge intervals": sort by start, keep the running end.',
    },
    firstTry: `function freeTime(plans, from, to) {
  const gaps = [];
  let at = from;
  let left = plans.slice();
  while (at < to) {
    const now = left.filter((p) => p[0] <= at && p[1] > at);
    if (now.length) { at = Math.max(...now.map((p) => p[1])); continue; }
    left = left.filter((p) => p[1] > at);
    let next = to;
    for (const p of left) if (p[0] > at && p[0] < next) next = p[0];
    gaps.push([at, next]);
    at = next;
  }
  return gaps;
}`,
    solution: `function freeTime(plans, from, to) {
  const gaps = [];
  let busyUntil = from;
  for (const [start, end] of [...plans].sort((a, b) => a[0] - b[0])) {
    if (start >= to) break;
    if (start > busyUntil) gaps.push([busyUntil, start]);
    busyUntil = Math.max(busyUntil, end);
  }
  if (busyUntil < to) gaps.push([busyUntil, to]);
  return gaps;
}`,
  },
  {
    id: 'sortasnap-top-faces',
    app: 'Sort-A-Snap',
    title: 'Who is in the most photos?',
    minutes: 12,
    kind: 'BUILD',
    story:
      'The wedding album is in. The bride’s mother wants a wall of fame: the people who got themselves into the most photos.',
    task: 'Write `wallOfFame(photos, count)`. Each photo is a list of names. Return the `count` names seen in the most photos, most first. On a tie, alphabetical order.',
    starter: 'function wallOfFame(photos, count) {\n  \n}\n',
    tests: [
      {
        name: 'Most photos first',
        code: `equal(wallOfFame([['Asha', 'Ravi'], ['Asha'], ['Ravi', 'Asha', 'Meera']], 2), ['Asha', 'Ravi']);`,
      },
      {
        name: 'A tie goes by name',
        code: `equal(wallOfFame([['Zoya', 'Dev'], ['Dev', 'Zoya']], 2), ['Dev', 'Zoya']);`,
      },
      {
        name: 'Fewer people than places',
        code: `equal(wallOfFame([['Asha']], 5), ['Asha']);`,
      },
      {
        name: 'Found twice in one photo counts once',
        code: `equal(wallOfFame([['Ravi', 'Ravi', 'Ravi'], ['Asha'], ['Asha']], 1), ['Asha']);`,
      },
    ],
    silver: {
      goal: 'A big wedding: 12,000 photos and 6,000 guests, in under 2 seconds.',
      test: {
        name: '12,000 photos',
        setup: `var __photos = Array.from({ length: 12000 }, (_, i) => ['G' + (i % 6000), 'G' + ((i * 7) % 6000), 'Bride']);`,
        code: `const r = wallOfFame(__photos, 3); equal(r[0], 'Bride'); equal(r.length, 3);`,
        limitMs: 2000,
      },
    },
    hints: [
      'Before you can rank people you need a number for each of them.',
      'One walk through all photos, and a `Map` from name to count. Careful: the same name twice in one photo.',
      '`for (const name of new Set(photo)) counts.set(name, (counts.get(name) ?? 0) + 1)`, then sort the entries by count, then by name.',
    ],
    concept: {
      name: 'Counting with a map',
      lesson:
        'Count first, rank later. One pass fills a `Map` from thing to count, then you sort only the **different** things, which are usually far fewer than the items.\n\nTwo rules in one sort: `b.count - a.count || a.name.localeCompare(b.name)`. The second part only speaks when the first is zero.',
      interview:
        '"Top K frequent elements" is this. If they push for more, mention a heap: no need to sort everything for the top three.',
    },
    firstTry: `function wallOfFame(photos, count) {
  const names = [...new Set(photos.flat())];
  const times = (n) => photos.filter((p) => p.includes(n)).length;
  return names.map((n) => [n, times(n)]).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, count).map((x) => x[0]);
}`,
    solution: `function wallOfFame(photos, count) {
  const counts = new Map();
  for (const photo of photos) {
    for (const name of new Set(photo)) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, count)
    .map(([name]) => name);
}`,
  },
  {
    id: 'spendlog-worst-week',
    app: 'SpendLog',
    title: 'The most expensive week',
    minutes: 12,
    kind: 'BUILD',
    story:
      'SpendLog wants to tell you about your worst week ever. Not Monday to Sunday: any days in a row.',
    task: 'Write `worstStretch(spent, days)`. `spent` is one amount per day. Return the highest total of `days` days in a row. With fewer days than that, return the total of all of them.',
    starter: 'function worstStretch(spent, days) {\n  \n}\n',
    tests: [
      { name: 'Two days in a row', code: `equal(worstStretch([100, 900, 800, 50], 2), 1700);` },
      { name: 'The worst one is at the end', code: `equal(worstStretch([1, 1, 5, 9], 2), 14);` },
      { name: 'Fewer days than asked', code: `equal(worstStretch([10, 20], 7), 30);` },
      { name: 'Refunds are negative', code: `equal(worstStretch([-5, -2, -9], 2), -7);` },
      { name: 'No days yet', code: `equal(worstStretch([], 7), 0);` },
    ],
    silver: {
      goal: 'Every minute of two months: 80,000 values and a stretch of 20,000, in under 1.5 seconds.',
      test: {
        name: '80,000 values',
        setup: `var __spent = Array.from({ length: 80000 }, (_, i) => (i >= 50000 && i < 70000 ? 3 : 1));`,
        code: `equal(worstStretch(__spent, 20000), 60000);`,
        limitMs: 1500,
      },
    },
    hints: [
      'Day 1–7 and day 2–8 have six days in common. Are you adding those up again?',
      'Moving one day on changes the total by exactly two numbers. Which ones?',
      'Keep one running total: add the new day, subtract the day that fell out, remember the highest. Start "highest" at the first full stretch, not at 0.',
    ],
    concept: {
      name: 'Sliding window',
      lesson:
        'When neighbouring answers share most of their work, don’t redo it. Slide: add what comes in, subtract what goes out.\n\nThat turns more than a billion additions into 80,000. And start your "best so far" from a real answer: starting at 0 breaks as soon as everything is negative.',
      interview:
        'Listen for "in a row", "substring", "subarray", "within the last N". That is a window.',
    },
    firstTry: `function worstStretch(spent, days) {
  if (spent.length <= days) return spent.reduce((a, b) => a + b, 0);
  let best = -Infinity;
  for (let i = 0; i + days <= spent.length; i++) {
    let total = 0;
    for (let j = i; j < i + days; j++) total += spent[j];
    best = Math.max(best, total);
  }
  return best;
}`,
    solution: `function worstStretch(spent, days) {
  let total = 0;
  let best = -Infinity;
  for (let i = 0; i < spent.length; i++) {
    total += spent[i];
    if (i >= days) total -= spent[i - days];
    if (i >= days - 1) best = Math.max(best, total);
  }
  return best === -Infinity ? total : best;
}`,
  },
  {
    id: 'sortasnap-flaky-upload',
    app: 'Sort-A-Snap',
    title: 'Uploading from the wedding hall',
    minutes: 15,
    kind: 'BUILD',
    story:
      'The hall’s Wi-Fi drops every few seconds. A guest’s photo is sent in pieces, and one failed piece currently ruins the whole upload.',
    task: 'Write `async upload(pieces, send)`. `send(piece)` returns a promise that may fail. Try each piece up to 3 times. Return the results in order. If a piece fails 3 times, throw its last error.',
    starter: 'async function upload(pieces, send) {\n  \n}\n',
    tests: [
      {
        name: 'All goes well',
        code: `equal(await upload([1, 2, 3], async (p) => p * 10), [10, 20, 30]);`,
      },
      {
        name: 'A piece that fails twice still arrives',
        code: `let n = 0; equal(await upload(['a', 'b'], async (p) => { if (p === 'b' && ++n < 3) throw new Error('drop'); return p.toUpperCase(); }), ['A', 'B']);`,
      },
      {
        name: 'Three failures: gives up with the last error',
        code: `let n = 0, msg = 'nothing thrown'; try { await upload(['a'], async () => { n++; throw new Error('drop ' + n); }); } catch (e) { msg = e.message; } equal(msg, 'drop 3'); equal(n, 3);`,
      },
      { name: 'Nothing to send', code: `equal(await upload([], async (p) => p), []);` },
    ],
    silver: {
      goal: 'Send the pieces at the same time, not one after another. The order of the results stays.',
      test: {
        name: 'All pieces start together',
        code: `const waiting = [];
               const done = upload([1, 2, 3, 4], (p) => new Promise((r) => waiting.push(() => r(p))));
               for (let i = 0; i < 200 && waiting.length < 4; i++) await null;
               const started = waiting.length;
               for (let i = 0; i < 200; i++) { while (waiting.length) waiting.pop()(); await null; }
               if (started < 4) throw new Error('only ' + started + ' of 4 pieces started before the first one finished');
               equal(await done, [1, 2, 3, 4]);`,
      },
    },
    hints: [
      'Forget the list for a moment. Can you write a function that sends **one** piece with three tries?',
      'A `for` loop with `try { return await send(piece) } catch (e) { lastError = e }`. After the loop, throw.',
      'For silver: `await` inside a loop waits for each piece. `Promise.all(pieces.map(sendWithRetry))` starts them all and keeps the order.',
    ],
    concept: {
      name: 'Promises and retries',
      lesson:
        'Split it: one function that is stubborn about **one** piece, and one line that runs it for all.\n\n`return await` inside `try` matters. With a plain `return`, the promise leaves before it fails and your `catch` never sees it.\n\n`Promise.all` starts nothing itself: `map` starts all of them, `all` waits and keeps the order.',
      interview:
        'Follow-ups to expect: wait longer between tries (backoff), and never more than N at a time.',
    },
    firstTry: `async function upload(pieces, send) {
  const out = [];
  for (const piece of pieces) {
    let last;
    let ok = false;
    for (let i = 0; i < 3 && !ok; i++) {
      try { out.push(await send(piece)); ok = true; } catch (e) { last = e; }
    }
    if (!ok) throw last;
  }
  return out;
}`,
    solution: `async function upload(pieces, send) {
  const sendOne = async (piece) => {
    let lastError;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await send(piece);
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError;
  };
  return Promise.all(pieces.map(sendOne));
}`,
  },
  {
    id: 'campfire-subtitle',
    app: 'Campfire',
    title: 'The right line at the right second',
    minutes: 13,
    kind: 'BUILD',
    story:
      'Someone drags the seek bar through a three-hour film. For every pixel, Campfire has to find the subtitle for that second, and the player stutters.',
    task: 'Write `lineAt(lines, time)`. `lines` are `{ start, end, text }`, sorted by start, never overlapping. Return the text shown at `time`, or `null` in a silence. At `end` the line is already gone.',
    starter: 'function lineAt(lines, time) {\n  \n}\n',
    tests: [
      {
        name: 'Inside a line',
        code: `equal(lineAt([{ start: 1, end: 3, text: 'Hi' }, { start: 5, end: 8, text: 'Run!' }], 6), 'Run!');`,
      },
      {
        name: 'In a silence',
        code: `equal(lineAt([{ start: 1, end: 3, text: 'Hi' }, { start: 5, end: 8, text: 'Run!' }], 4), null);`,
      },
      {
        name: 'The first moment counts',
        code: `equal(lineAt([{ start: 1, end: 3, text: 'Hi' }], 1), 'Hi');`,
      },
      {
        name: 'The last one doesn’t',
        code: `equal(lineAt([{ start: 1, end: 3, text: 'Hi' }], 3), null);`,
      },
      { name: 'No subtitles', code: `equal(lineAt([], 10), null);` },
      {
        name: 'Before the first line',
        code: `equal(lineAt([{ start: 5, end: 8, text: 'Run!' }], 0), null);`,
      },
    ],
    silver: {
      goal: 'One long drag: 20,000 lookups in 20,000 lines, in under 1.5 seconds.',
      test: {
        name: '20,000 lookups',
        setup: `var __lines = Array.from({ length: 20000 }, (_, i) => ({ start: i * 2, end: i * 2 + 1, text: 'L' + i }));`,
        code: `for (let i = 0; i < 20000; i++) { if (lineAt(__lines, i * 2 + 0.5) !== 'L' + i) throw new Error('wrong line at ' + (i * 2 + 0.5)); }`,
        limitMs: 1500,
      },
    },
    hints: [
      'The lines are sorted, and your code doesn’t use that yet. How do you find a name in a phone book?',
      'Look at the middle line. Too late in the film? Forget everything after it. Too early? Forget everything before.',
      'Keep `low` and `high`. While `low <= high`: take `mid`, return if `time` is inside, else move `high = mid - 1` or `low = mid + 1`.',
    ],
    concept: {
      name: 'Binary search',
      lesson:
        'Sorted data lets every look throw away half of what is left. 20,000 lines take 15 looks at most, a million take 20.\n\nThe bugs live at the edges: `low <= high` (not `<`), and always move past `mid`, or you loop forever.',
      interview:
        'The word "sorted" in a question is a hint. Also for "smallest value that works": you can search answers, not only lists.',
    },
    firstTry: `function lineAt(lines, time) {
  const line = lines.find((l) => l.start <= time && time < l.end);
  return line ? line.text : null;
}`,
    solution: `function lineAt(lines, time) {
  let low = 0;
  let high = lines.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const line = lines[mid];
    if (time < line.start) high = mid - 1;
    else if (time >= line.end) low = mid + 1;
    else return line.text;
  }
  return null;
}`,
  },
  {
    id: 'trippin-undo',
    app: 'Trippin',
    title: 'Undo the undo',
    minutes: 13,
    kind: 'BUILD',
    story:
      'You drag the fort to Tuesday, undo it, then drag the museum to Friday. Now "redo" brings back the fort and the plan is a mess.',
    task: 'Write `createHistory(first)`. It returns `{ now(), change(next), undo(), redo() }`. `undo` and `redo` return the current value, also when there is nothing to undo. A new change clears everything that could be redone.',
    starter:
      'function createHistory(first) {\n  return {\n    now() {},\n    change(next) {},\n    undo() {},\n    redo() {},\n  };\n}\n',
    tests: [
      {
        name: 'Change, then undo',
        code: `const h = createHistory('Mon'); h.change('Tue'); equal(h.now(), 'Tue'); equal(h.undo(), 'Mon'); equal(h.now(), 'Mon');`,
      },
      {
        name: 'Redo brings it back',
        code: `const h = createHistory(1); h.change(2); h.change(3); h.undo(); h.undo(); equal(h.redo(), 2); equal(h.redo(), 3);`,
      },
      {
        name: 'Nothing to undo or redo',
        code: `const h = createHistory('a'); equal(h.undo(), 'a'); equal(h.redo(), 'a');`,
      },
      {
        name: 'A new change clears redo',
        code: `const h = createHistory('a'); h.change('b'); h.undo(); h.change('c'); equal(h.redo(), 'c'); equal(h.undo(), 'a');`,
      },
    ],
    silver: {
      goal: 'Remember only the last 100 steps, so a long day of planning doesn’t fill the memory.',
      test: {
        name: 'Goes back 100 steps, no further',
        code: `const h = createHistory(0); for (let i = 1; i <= 500; i++) h.change(i); for (let i = 0; i < 300; i++) h.undo(); equal(h.now(), 400); for (let i = 0; i < 300; i++) h.redo(); equal(h.now(), 500);`,
      },
    },
    hints: [
      'Which change do you undo first: the oldest, or the newest?',
      'Two piles: "past" and "future". Undo moves one step from past to future. What does redo do?',
      'On `change`: push the current value on `past`, set the new one, empty `future`. For silver: if `past` is longer than 100, drop its first.',
    ],
    concept: {
      name: 'Stacks',
      lesson:
        'Last in, first out: that is a stack, and an array with `push` and `pop` is one.\n\nUndo is two of them facing each other. Every step moves the current value onto one pile and takes the new one off the other. A new change throws the future away, because it no longer follows from the present.',
      interview: 'Matching brackets, "next greater element", browser back and forward: all stacks.',
    },
    firstTry: `function createHistory(first) {
  let all = [first];
  let at = 0;
  return {
    now: () => all[at],
    change(next) { all = all.slice(0, at + 1); all.push(next); at++; },
    undo() { if (at > 0) at--; return all[at]; },
    redo() { if (at < all.length - 1) at++; return all[at]; },
  };
}`,
    solution: `function createHistory(first) {
  let current = first;
  let past = [];
  let future = [];
  return {
    now: () => current,
    change(next) {
      past.push(current);
      if (past.length > 100) past.shift();
      current = next;
      future = [];
    },
    undo() {
      if (past.length) {
        future.push(current);
        current = past.pop();
      }
      return current;
    },
    redo() {
      if (future.length) {
        past.push(current);
        current = future.pop();
      }
      return current;
    },
  };
}`,
  },
  {
    id: 'trippin-fewest-buses',
    app: 'Trippin',
    title: 'Fewest buses to the temple',
    minutes: 15,
    kind: 'BUILD',
    story:
      'Trippin knows which places have a direct bus between them. Your friends are tired and want the fewest buses, not the shortest road.',
    task: 'Write `fewestBuses(buses, from, to)`. `buses` are pairs like `["Fort", "Market"]` and run both ways. Return how many buses it takes, or `-1` if you can’t get there.',
    starter: 'function fewestBuses(buses, from, to) {\n  \n}\n',
    tests: [
      {
        name: 'A direct bus',
        code: `equal(fewestBuses([['Fort', 'Market']], 'Fort', 'Market'), 1);`,
      },
      {
        name: 'Takes the way with fewer buses',
        code: `equal(fewestBuses([['A', 'B'], ['B', 'C'], ['C', 'D'], ['A', 'D']], 'A', 'D'), 1);`,
      },
      {
        name: 'Buses run both ways',
        code: `equal(fewestBuses([['Temple', 'Lake'], ['Lake', 'Hotel']], 'Hotel', 'Temple'), 2);`,
      },
      { name: 'No way there', code: `equal(fewestBuses([['A', 'B'], ['C', 'D']], 'A', 'D'), -1);` },
      { name: 'Already there', code: `equal(fewestBuses([['A', 'B']], 'A', 'A'), 0);` },
      {
        name: 'Going round in circles',
        code: `equal(fewestBuses([['A', 'B'], ['B', 'C'], ['C', 'A']], 'A', 'Z'), -1);`,
      },
    ],
    silver: {
      goal: 'A whole country: 15,000 bus lines, in under 2 seconds.',
      test: {
        name: '15,000 lines',
        setup: `var __buses = Array.from({ length: 15000 }, (_, i) => ['P' + i, 'P' + (i + 1)]);`,
        code: `equal(fewestBuses(__buses, 'P0', 'P15000'), 15000);`,
        limitMs: 2000,
      },
    },
    hints: [
      'Think in rounds. Where can you be after one bus? And after two?',
      'Keep the places of this round and a `Set` of places you have already been, so you never go back.',
      'First build a `Map` from place to its neighbours. Without it you read all bus lines again for every place.',
    ],
    concept: {
      name: 'Breadth-first search',
      lesson:
        'Spread out one step at a time: first everything one bus away, then two. The first time you reach the goal, that is the fewest.\n\nTwo things make it work: a **visited** set, or circles never end, and a map of neighbours, so each bus line is read once.',
      interview:
        '"Fewest steps", "shortest path" with equal steps, "how many levels": breadth-first. If the steps have different costs, say Dijkstra.',
    },
    firstTry: `function fewestBuses(buses, from, to) {
  if (from === to) return 0;
  const been = new Set([from]);
  let here = [from];
  for (let n = 1; here.length; n++) {
    const next = [];
    for (const place of here) {
      for (const [a, b] of buses) {
        const other = a === place ? b : b === place ? a : null;
        if (other === null || been.has(other)) continue;
        if (other === to) return n;
        been.add(other);
        next.push(other);
      }
    }
    here = next;
  }
  return -1;
}`,
    solution: `function fewestBuses(buses, from, to) {
  if (from === to) return 0;
  const near = new Map();
  const link = (a, b) => {
    if (!near.has(a)) near.set(a, []);
    near.get(a).push(b);
  };
  for (const [a, b] of buses) {
    link(a, b);
    link(b, a);
  }
  const been = new Set([from]);
  let here = [from];
  for (let taken = 1; here.length; taken++) {
    const next = [];
    for (const place of here) {
      for (const other of near.get(place) ?? []) {
        if (been.has(other)) continue;
        if (other === to) return taken;
        been.add(other);
        next.push(other);
      }
    }
    here = next;
  }
  return -1;
}`,
  },
  {
    id: 'spendlog-settle-up',
    app: 'SpendLog',
    title: 'Who owes whom?',
    minutes: 15,
    kind: 'BUILD',
    story:
      'Back from Goa. Asha paid for the hotel, Ravi for the food, and nobody wants to do the maths, or to make nine small transfers.',
    task: 'Write `settle(expenses)`. Each is `{ by, amount, among }`: who paid, how much, and the names who share it equally. Return payments `{ from, to, amount }` that make everyone even. Any correct set of payments wins bronze. All shares are whole numbers.',
    starter: 'function settle(expenses) {\n  \n}\n',
    tests: [
      {
        name: 'One dinner for two',
        code: `equal(settle([{ by: 'Asha', amount: 100, among: ['Asha', 'Ravi'] }]), [{ from: 'Ravi', to: 'Asha', amount: 50 }]);`,
      },
      { name: 'Nothing spent', code: `equal(settle([]), []);` },
      {
        name: 'Already even: no payments',
        code: `equal(settle([{ by: 'A', amount: 20, among: ['A', 'B'] }, { by: 'B', amount: 20, among: ['A', 'B'] }]), []);`,
      },
      {
        name: 'Everyone ends up even',
        code: `const left = { A: 50, B: -10, C: -40 };
               const pays = settle([{ by: 'A', amount: 90, among: ['A', 'B', 'C'] }, { by: 'B', amount: 60, among: ['B', 'C'] }, { by: 'C', amount: 30, among: ['A', 'B', 'C'] }]);
               for (const p of pays) { if (!(p.amount > 0)) throw new Error('a payment must be more than 0'); left[p.from] += p.amount; left[p.to] -= p.amount; }
               equal(left, { A: 0, B: 0, C: 0 });`,
      },
    ],
    silver: {
      goal: 'As few transfers as people minus one, however many expenses there were.',
      test: {
        name: '5 friends, 200 expenses, at most 4 transfers',
        setup: `var __who = ['A', 'B', 'C', 'D', 'E'];
                var __trip = Array.from({ length: 200 }, (_, i) => ({ by: __who[(i * i) % 5], amount: 50 * ((i % 7) + 1), among: __who }));`,
        code: `const left = Object.fromEntries(__who.map((w) => [w, 0]));
               for (const e of __trip) { left[e.by] += e.amount; for (const w of e.among) left[w] -= e.amount / 5; }
               const pays = settle(__trip); for (const p of pays) { left[p.from] += p.amount; left[p.to] -= p.amount; }
               equal(left, { A: 0, B: 0, C: 0, D: 0, E: 0 });
               if (pays.length > 4) throw new Error(pays.length + ' transfers, 4 are enough');`,
      },
    },
    hints: [
      'Does it matter **which** dinner the money was for, or only how much each person is up or down in the end?',
      'One number per person: paid minus share. The numbers always add up to zero.',
      'Take someone who is down and someone who is up, transfer the smaller of the two amounts, and one of them is finished. Repeat.',
    ],
    concept: {
      name: 'Greedy with balances',
      lesson:
        'Reduce the story to one number per person first. Two hundred expenses become five balances, and the rest is easy.\n\nThen be greedy: every transfer finishes at least one person. The last one settles two at once, so you never need more than people minus one.',
      interview:
        'Greedy is right when one step never spoils the next. Say **why** it doesn’t: here, each transfer takes one person out for good.',
    },
    firstTry: `function settle(expenses) {
  const out = [];
  const net = {};
  for (const e of expenses) {
    for (const w of e.among) if (w !== e.by) {
      const k = w + '>' + e.by;
      const r = e.by + '>' + w;
      net[k] = (net[k] ?? 0) + e.amount / e.among.length;
      net[r] = (net[r] ?? 0) - e.amount / e.among.length;
    }
  }
  for (const k in net) if (net[k] > 0) { const [from, to] = k.split('>'); out.push({ from, to, amount: net[k] }); }
  return out;
}`,
    solution: `function settle(expenses) {
  const balance = new Map();
  const add = (who, amount) => balance.set(who, (balance.get(who) ?? 0) + amount);
  for (const { by, amount, among } of expenses) {
    add(by, amount);
    for (const who of among) add(who, -amount / among.length);
  }
  const up = [...balance].filter(([, b]) => b > 0);
  const down = [...balance].filter(([, b]) => b < 0);
  const payments = [];
  while (up.length && down.length) {
    const amount = Math.min(up[0][1], -down[0][1]);
    payments.push({ from: down[0][0], to: up[0][0], amount });
    up[0][1] -= amount;
    down[0][1] += amount;
    if (up[0][1] === 0) up.shift();
    if (down[0][1] === 0) down.shift();
  }
  return payments;
}`,
  },
];

export const missionById = (id: string): Mission | undefined => MISSIONS.find((m) => m.id === id);
