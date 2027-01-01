// The small client that later lessons are given (`llm`): plain fetch, and
// names that belong to no vendor. In your own project this would be the one
// file that knows which vendor you use.
import { countTokens } from './tokens.mjs';

class LlmError extends Error {
  constructor(message, fields) {
    super(message);
    this.name = 'LlmError';
    Object.assign(this, fields);
  }
}

const toWire = (m) => {
  if (m?.role === 'tool') return { role: 'tool', tool_call_id: m.toolCallId, content: m.content };
  if (m?.role === 'assistant' && m.toolCalls?.length)
    return {
      role: 'assistant',
      content: m.content ?? null,
      tool_calls: m.toolCalls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.arguments } })),
    };
  return { role: m?.role, content: m?.content };
};

export function createLlm(server, { model = 'small', embeddingModel = 'embed-1' } = {}) {
  async function post(path, body, signal) {
    let res;
    try {
      res = await fetch(`${server.url}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${server.apiKey}` },
        body: JSON.stringify(body),
        signal,
      });
    } catch (error) {
      if (signal?.aborted) throw signal.reason;
      throw new LlmError('The model could not be reached, or closed the connection.', { code: 'NO_ANSWER', cause: error });
    }
    if (res.ok) return res;
    const text = await res.text();
    let message = text;
    try {
      message = JSON.parse(text).error?.message ?? text;
    } catch {
      /* an HTML error page, say */
    }
    const after = res.headers.get('retry-after');
    throw new LlmError(`The model answered ${res.status}: ${message}`, { status: res.status, ...(after === null ? {} : { retryAfterMs: Number(after) * 1000 }) });
  }
  const chatBody = ({ model: name = model, messages, tools, schema, maxTokens, temperature }) => ({
    model: name,
    messages: (messages ?? []).map(toWire),
    ...(tools?.length
      ? { tools: tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } })) }
      : {}),
    ...(schema ? { response_format: { type: 'json_schema', json_schema: { name: 'reply', schema, strict: true } } } : {}),
    ...(maxTokens === undefined ? {} : { max_tokens: maxTokens }),
    ...(temperature === undefined ? {} : { temperature }),
  });

  return {
    /** `{ text, toolCalls: [{ id, name, arguments }], finish, usage: { input, output }, model }`. No retries. */
    async chat(request) {
      const res = await post('/chat/completions', chatBody(request), request.signal);
      const reply = await res.json();
      const [choice] = reply.choices;
      return {
        text: choice.message.content ?? '',
        toolCalls: (choice.message.tool_calls ?? []).map((c) => ({ id: c.id, name: c.function.name, arguments: c.function.arguments })),
        finish: choice.finish_reason,
        usage: { input: reply.usage.prompt_tokens, output: reply.usage.completion_tokens },
        model: reply.model,
      };
    },
    /** The reply piece by piece: `for await (const text of llm.stream({ messages }))`. Throws if it breaks off. */
    async *stream(request) {
      const res = await post('/chat/completions', { ...chatBody(request), stream: true }, request.signal);
      const decoder = new TextDecoder();
      let rest = '';
      let done = false;
      try {
        for await (const chunk of res.body) {
          rest += decoder.decode(chunk, { stream: true });
          const lines = rest.split('\n');
          rest = lines.pop();
          for (const line of lines) {
            if (!line.startsWith('data: ')) continue;
            if (line === 'data: [DONE]') {
              done = true;
              return;
            }
            const text = JSON.parse(line.slice(6)).choices[0]?.delta?.content;
            if (text) yield text;
          }
        }
      } catch (error) {
        if (request.signal?.aborted) throw request.signal.reason;
        if (!done) throw new LlmError('The reply broke off.', { code: 'BROKEN_OFF', cause: error });
        throw error;
      }
      if (!done) throw new LlmError('The reply broke off.', { code: 'BROKEN_OFF' });
    },
    /** One vector per text, in the same order. At most 100 texts per call. */
    async embed(texts, { signal } = {}) {
      const res = await post('/embeddings', { model: embeddingModel, input: texts }, signal);
      return (await res.json()).data.map((d) => d.embedding);
    },
    countTokens,
  };
}
