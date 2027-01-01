export function classifyMessages({ rules, examples, user, today }, text) {
  return [
    { role: 'system', content: rules },
    ...examples.flatMap(({ input, label }) => [
      { role: 'user', content: input },
      { role: 'assistant', content: label },
    ]),
    { role: 'user', content: `Today is ${today}. The customer has the plan "${user.plan}".\n\nEmail:\n${text}` },
  ];
}
