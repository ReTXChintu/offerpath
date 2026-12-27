function findRepeats(sms, emails) {
  return emails.filter((e) => sms.some((s) => s.ref === e.ref && s.amount === e.amount)).map((e) => e.id);
}
