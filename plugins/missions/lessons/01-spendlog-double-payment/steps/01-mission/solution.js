function findRepeats(sms, emails) {
  const seen = new Set(sms.map((s) => s.ref + '|' + s.amount));
  return emails.filter((e) => seen.has(e.ref + '|' + e.amount)).map((e) => e.id);
}
