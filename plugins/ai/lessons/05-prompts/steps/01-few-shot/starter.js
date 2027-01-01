export function classifyMessages({ rules, examples, user, today }, text) {
  const shown = examples.map((e) => `${e.input} => ${e.label}`).join('\n');
  return [
    { role: 'system', content: `Today is ${today}. The user has the plan ${user.plan}.\n${rules}\n${shown}` },
    { role: 'user', content: text },
  ];
}
