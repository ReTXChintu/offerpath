// The lab's stand-in for a language model: a real HTTP server on 127.0.0.1
// whose answers are scripted. No model, no key, no cost, and the same answer
// every time.
//
// The wire format is the widely copied "chat completions" one (OpenAI's shape,
// which many other vendors and local servers offer too), cut down to what the
// lessons need: messages with roles, tools, a JSON schema, streaming as
// server-sent events that end with [DONE], `usage`, and embeddings.
//
//   const m = await startModel(clock);
//   m.reply('Hello', { fail: 429, retryAfter: 3 }, { drop: true });  // the next calls, in this order
//   m.brain = (request) => 'when the list is empty';
//   m.requests                                                      // what arrived, and when
import { createServer } from 'node:http';

import { DIMENSIONS, embedText } from './embed.mjs';
import { countTokens } from './tokens.mjs';

export const API_KEY = 'lab-key';

const ROLES = ['system', 'user', 'assistant', 'tool'];

/** What a real API would refuse with a 400, or null. */
function badRequest(body) {
  if (typeof body.model !== 'string' || !body.model) return 'you must provide a model parameter';
  if (!Array.isArray(body.messages) || !body.messages.length) return "'messages' must be a list with at least one message";
  let open = []; // tool calls that still need a result
  for (const [i, m] of body.messages.entries()) {
    if (!ROLES.includes(m?.role)) return `messages[${i}].role must be one of ${ROLES.join(', ')}; got ${JSON.stringify(m?.role)}`;
    if (m.role === 'tool') {
      if (!open.includes(m.tool_call_id)) return `messages[${i}]: a message with role 'tool' must answer a tool call of the assistant message before it`;
      open = open.filter((id) => id !== m.tool_call_id);
    } else if (open.length) return `an assistant message with tool calls must be followed by a tool message for each of them; missing: ${open.join(', ')}`;
    if (m.role === 'assistant' && m.tool_calls?.length) open = m.tool_calls.map((c) => c.id);
    else if (typeof m.content !== 'string') return `messages[${i}].content must be a string; got ${m.content === null ? 'null' : typeof m.content}`;
  }
  return open.length ? `an assistant message with tool calls must be followed by a tool message for each of them; missing: ${open.join(', ')}` : null;
}

const textOf = (body) => body.messages.map((m) => `${m.content ?? ''}${m.tool_calls ? JSON.stringify(m.tool_calls) : ''}`).join('\n');

export async function startModel(clock, { latencyMs = 300, contextWindow = 100_000 } = {}) {
  const script = [];
  const embedScript = [];
  const sockets = new Set();
  let ids = 0;

  const model = {
    url: '',
    apiKey: API_KEY,
    /** Every chat request that arrived: `{ at, body, messages, model, text, headers, status, aborted, finished }`. */
    requests: [],
    /** Every embeddings request: `{ at, input }`. */
    embeddings: [],
    latencyMs,
    /** Decides the reply when nothing is scripted. */
    brain: () => 'OK.',
    /** The next replies, in order: a text, `{ text }`, `{ toolCalls }`, `{ json }`, `{ fail }`, `{ drop }`, or a function of the request. */
    reply(...next) {
      script.push(...next);
      return model;
    },
    replyEmbeddings(...next) {
      embedScript.push(...next);
      return model;
    },
    async close() {
      for (const s of sockets) s.destroy();
      await new Promise((resolve) => server.close(resolve));
    },
  };

  const send = (res, status, value, headers = {}) => {
    res.writeHead(status, { 'content-type': 'application/json', ...headers });
    res.end(typeof value === 'string' ? value : JSON.stringify(value));
  };
  const failure = (res, spec) => {
    const type = spec.fail === 429 ? 'rate_limit_error' : spec.fail >= 500 ? 'server_error' : 'invalid_request_error';
    const headers = spec.retryAfter === undefined ? {} : { 'retry-after': String(spec.retryAfter) };
    send(res, spec.fail, spec.body ?? { error: { type, message: spec.message ?? `The model answered ${spec.fail}.` } }, headers);
  };

  async function chat(req, res, body) {
    const entry = { at: clock.now(), body, messages: body.messages ?? [], model: body.model, headers: req.headers, status: null, aborted: false, finished: false };
    model.requests.push(entry);
    res.on('close', () => {
      if (!res.writableFinished) entry.aborted = true;
    });
    const wrong = badRequest(body);
    if (wrong) {
      entry.status = 400;
      return failure(res, { fail: 400, message: wrong });
    }
    entry.text = textOf(body);
    if (countTokens(entry.text) + (body.max_tokens ?? 0) > contextWindow) {
      entry.status = 400;
      return failure(res, { fail: 400, message: `This model's context window is ${contextWindow} tokens. The request needs ${countTokens(entry.text) + (body.max_tokens ?? 0)}.` });
    }
    let spec = script.length ? script.shift() : model.brain;
    if (typeof spec === 'function') spec = await spec(entry);
    if (typeof spec === 'string') spec = { text: spec };
    if (spec.json !== undefined) spec = { ...spec, text: JSON.stringify(spec.json) };
    await clock.sleep(spec.delayMs ?? model.latencyMs);
    if (entry.aborted) return;
    entry.status = spec.fail ?? 200;
    if (spec.drop && spec.text === undefined) {
      entry.status = null;
      return req.socket.destroy();
    }
    if (spec.fail) return failure(res, spec);

    let text = spec.text ?? '';
    let finish = spec.toolCalls ? 'tool_calls' : 'stop';
    const max = body.max_tokens ?? Infinity;
    if (countTokens(text) > max) {
      text = text.slice(0, max * 4);
      finish = 'length';
    }
    finish = spec.finish ?? finish;
    const toolCalls = spec.toolCalls?.map((c) => ({
      id: c.id ?? `call_${++ids}`,
      type: 'function',
      function: { name: c.name, arguments: typeof c.arguments === 'string' ? c.arguments : JSON.stringify(c.arguments ?? {}) },
    }));
    const usage = { prompt_tokens: countTokens(entry.text), completion_tokens: countTokens(text) + countTokens(toolCalls ? JSON.stringify(toolCalls) : '') };
    usage.total_tokens = usage.prompt_tokens + usage.completion_tokens;
    const base = { id: `chat_${model.requests.length}`, model: body.model };
    entry.reply = toolCalls ? { toolCalls } : text;

    if (!body.stream) {
      send(res, 200, {
        ...base,
        object: 'chat.completion',
        choices: [{ index: 0, message: { role: 'assistant', content: toolCalls ? null : text, ...(toolCalls ? { tool_calls: toolCalls } : {}) }, finish_reason: finish }],
        usage,
      });
      entry.finished = true;
      return;
    }
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
    res.flushHeaders();
    const event = (delta, finish_reason = null) => `data: ${JSON.stringify({ ...base, object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason }] })}\n\n`;
    // As in the real thing, the borders of the network's chunks have nothing to do with the events:
    // `rawChunks` cuts the bytes wherever a check wants them cut.
    const parts = spec.chunks ?? text.match(/\S+\s*|\s+/g) ?? [];
    const events = [event({ role: 'assistant', content: '' }), ...parts.map((p) => event({ content: p }))];
    if (!spec.drop) events.push(event({}, finish), 'data: [DONE]\n\n');
    let pieces = events.map((e) => Buffer.from(e));
    if (spec.cutEvery) {
      const all = Buffer.concat(pieces);
      pieces = [];
      for (let i = 0; i < all.length; i += spec.cutEvery) pieces.push(all.subarray(i, i + spec.cutEvery));
    }
    for (const piece of pieces) {
      if (entry.aborted) return;
      res.write(piece);
      entry.sent = (entry.sent ?? 0) + 1;
      await clock.sleep(spec.chunkMs ?? 50);
    }
    if (entry.aborted) return;
    if (spec.drop) return req.socket.destroy();
    res.end();
    entry.finished = true;
  }

  async function embeddings(res, body) {
    const input = Array.isArray(body.input) ? body.input : [body.input];
    model.embeddings.push({ at: clock.now(), input, model: body.model });
    if (!input.length || input.some((s) => typeof s !== 'string' || !s)) return failure(res, { fail: 400, message: "'input' must be a text, or a list of texts, and none may be empty" });
    if (input.length > 100) return failure(res, { fail: 400, message: `at most 100 texts per request; got ${input.length}` });
    const spec = embedScript.shift();
    await clock.sleep(spec?.delayMs ?? 50);
    if (spec?.fail) return failure(res, spec);
    send(res, 200, {
      object: 'list',
      model: body.model,
      data: input.map((text, index) => ({ object: 'embedding', index, embedding: embedText(text) })),
      usage: { prompt_tokens: input.reduce((n, s) => n + countTokens(s), 0), total_tokens: input.reduce((n, s) => n + countTokens(s), 0) },
    });
  }

  const server = createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      if (req.headers.authorization !== `Bearer ${API_KEY}`)
        return failure(res, { fail: 401, message: 'Send the key in the header "Authorization: Bearer <key>".' });
      let body;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        return failure(res, { fail: 400, message: 'The body is not valid JSON.' });
      }
      if (req.method === 'POST' && req.url === '/v1/chat/completions') return await chat(req, res, body);
      if (req.method === 'POST' && req.url === '/v1/embeddings') return await embeddings(res, body);
      failure(res, { fail: 404, message: `There is nothing at ${req.method} ${req.url}.` });
    } catch (e) {
      if (!res.headersSent && !res.destroyed) failure(res, { fail: 500, message: `The lab's model broke: ${e.message}` });
    }
  });
  server.on('connection', (s) => {
    sockets.add(s);
    s.on('close', () => sockets.delete(s));
    s.on('error', () => {});
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  server.unref();
  model.url = `http://127.0.0.1:${server.address().port}/v1`;
  model.dimensions = DIMENSIONS;
  return model;
}
