// The lab's embedding function: a stand-in for a learned model.
//
// A real embedding model learns from huge amounts of text which words and
// sentences mean about the same. This one is a small table, made by hand for
// the lab's documents: words that belong to one idea ("refund", "money back",
// "reimburse") point the same way, and every other word adds a little of its
// own. It is deterministic, so the same text always gives the same vector.
//
// Like the real thing, it is good at meaning and bad at codes and numbers:
// E-4012 and E-5007 look nearly the same to it (the hybrid search lesson).

const IDEAS = [
  ['refund', 'refunds', 'refunded', 'money', 'reimburse', 'reimbursed', 'reimbursement', 'moneyback', 'return', 'returned'],
  ['pay', 'paid', 'payment', 'payments', 'card', 'cards', 'charge', 'charged', 'charges', 'billing', 'bill', 'bills', 'invoice', 'invoices', 'vat', 'receipt', 'receipts', 'price', 'cost'],
  ['cancel', 'cancels', 'cancelled', 'cancelling', 'cancellation', 'stop', 'quit', 'terminate', 'unsubscribe', 'leave', 'leaving', 'close'],
  ['plan', 'plans', 'subscription', 'subscriptions', 'renew', 'renews', 'renewal', 'membership', 'yearly', 'monthly', 'annual'],
  ['password', 'passwords', 'login', 'log', 'sign', 'signin', 'credentials', 'locked', 'forgot', 'forgotten', 'reset', 'access'],
  ['export', 'exports', 'download', 'downloads', 'csv', 'backup', 'extract', 'spreadsheet'],
  ['api', 'request', 'requests', 'rate', 'limit', 'limits', 'throttle', 'throttled', 'throttling', 'quota', '429'],
  ['error', 'errors', 'code', 'codes', 'failed', 'fails', 'failure', 'broken', 'problem'],
  ['contract', 'contracts', 'agreement', 'sla', 'terms', 'signed'],
  ['discount', 'discounts', 'cheaper', 'reduction', 'rebate', 'percent'],
  ['support', 'answer', 'answers', 'reply', 'response', 'respond', 'respond', 'helpdesk', 'contact', 'hours'],
  ['delete', 'deleted', 'deletes', 'deletion', 'erase', 'erased', 'remove', 'removed', 'gdpr', 'privacy', 'personal'],
  ['team', 'member', 'members', 'colleague', 'colleagues', 'invite', 'invites', 'user', 'users', 'role', 'roles', 'seat', 'seats'],
  ['calendar', 'booking', 'bookings', 'appointment', 'appointments', 'schedule', 'slot', 'slots', 'meeting'],
  ['webhook', 'webhooks', 'callback', 'signature', 'endpoint', 'integration', 'integrations'],
  ['mobile', 'phone', 'app', 'ios', 'android', 'offline', 'tablet'],
];
const IDEA_OF = new Map(IDEAS.flatMap((words, i) => words.map((w) => [w, i])));
const STOP = new Set(
  'a an and any are as at back be been but by can could did do does for from get gets had has have how i if in into is it its just me my no not of on one or our out please so than that the their them then there this to up us was we what when where which who why will with within would you your'.split(
    ' ',
  ),
);
const OWN = 32;
export const DIMENSIONS = IDEAS.length + OWN;

function hash(word) {
  let h = 0x811c9dc5;
  for (let i = 0; i < word.length; i++) h = Math.imul(h ^ word.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

/** Lower-case words without the small ones; "e-4012" stays one word. */
export const wordsOf = (text) => (String(text).toLowerCase().match(/[\p{L}\p{N}]+(?:[-'][\p{L}\p{N}]+)*/gu) ?? []).filter((w) => !STOP.has(w));

/** One text as a vector of length 1 (all zeros for a text without a single word). */
export function embedText(text) {
  const v = new Array(DIMENSIONS).fill(0);
  for (const word of wordsOf(text)) {
    const idea = IDEA_OF.get(word);
    if (idea !== undefined) v[idea] += 1;
    // Digits are all alike to it: codes and numbers can't be told apart.
    v[IDEAS.length + (hash(word.replace(/\d/g, '0')) % OWN)] += idea === undefined ? 0.45 : 0.15;
  }
  const length = Math.hypot(...v);
  return length ? v.map((x) => Math.round((x / length) * 1e6) / 1e6) : v;
}
