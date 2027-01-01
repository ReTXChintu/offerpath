export async function askModel({ baseUrl, apiKey, model }, { system, user, maxTokens }) {
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model, messages: [{ role: 'user', content: user }] }),
  });
  const reply = await res.json();
  // TODO: the system message, the limit, the fields to return, and errors
  return { text: reply.choices[0].message.content };
}
