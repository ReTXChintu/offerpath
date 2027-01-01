async function failure(res) {
  const body = await res.text();
  let message = `The model answered ${res.status}.`;
  try {
    message = JSON.parse(body).error.message ?? message;
  } catch {
    // Not JSON: a proxy's error page. The status says enough.
  }
  return Object.assign(new Error(message), { status: res.status });
}

export async function askModel({ baseUrl, apiKey, model }, { system, user, maxTokens }) {
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      max_tokens: maxTokens,
    }),
  });
  if (!res.ok) throw await failure(res);

  const { choices, usage } = await res.json();
  return {
    text: choices[0].message.content,
    truncated: choices[0].finish_reason === 'length',
    tokens: { input: usage.prompt_tokens, output: usage.completion_tokens },
  };
}
