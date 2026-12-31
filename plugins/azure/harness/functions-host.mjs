// A small model of the Azure Functions host. The learner's code imports the
// real `@azure/functions` library (v4 programming model); the library registers
// each function with its host, which here is this file. The library also
// makes the context, reads the inputs and turns results into output bindings,
// so what a handler sees is what it sees in Azure.
//
//   const host = createFunctionsHost({ storage });      // before the learner's code loads
//   const res = await host.http('POST', '/api/files', { body });   // routing, methods, keys, 404
//   await host.queueTick();                              // one round of the storage queue triggers
//
// Modelled: HTTP routes (the /api prefix, {params}, methods, function keys, 204
// and 500), queue triggers (visibility while running, maxDequeueCount 5, then
// <queue>-poison, dequeueCount in triggerMetadata), output bindings to queues,
// blobs and tables, timer functions by hand, logs.
// Queue messages must be Base64, the host's default ("messageEncoding" in host.json):
// a plain text one fails without reaching the handler, and ends in the poison queue.
// Simplified: one instance; a failed message is visible again at once; no blob
// trigger polling, no bindings to services Azurite doesn't have, no host.json.
import { randomUUID } from 'node:crypto';

const KEY = 'lab-function-key';
const MAX_DEQUEUE = 5;

/** `orders/{id}/files/{*rest}` as a matcher: params or null. Constraints after ":" are read as "any". */
function matchRoute(route, path) {
  const want = route.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  const have = path.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  const params = {};
  for (let i = 0; i < want.length; i++) {
    const hole = /^\{(\*?)(\w+)(?::(\w+)[^}?]*)?(\?)?\}$/.exec(want[i]);
    if (hole?.[1]) {
      params[hole[2]] = decodeURIComponent(have.slice(i).join('/'));
      return params;
    }
    if (have[i] === undefined) {
      if (hole?.[4] && i === want.length - 1) return params;
      return null;
    }
    if (!hole) {
      if (want[i].toLowerCase() !== have[i].toLowerCase()) return null;
    } else {
      if (hole[3] === 'int' && !/^-?\d+$/.test(have[i])) return null;
      if (hole[3] === 'guid' && !/^[0-9a-f-]{36}$/i.test(have[i])) return null;
      params[hole[2]] = decodeURIComponent(have[i]);
    }
  }
  return want.length === have.length ? params : null;
}

const typed = (v) => (Buffer.isBuffer(v) ? { bytes: v } : typeof v === 'string' ? { string: v } : typeof v === 'number' ? { int: v } : { json: JSON.stringify(v) });
const plain = (d) => {
  if (!d) return undefined;
  if (d.json !== undefined) return JSON.parse(d.json);
  if (d.bytes !== undefined) return Buffer.from(d.bytes);
  return d.string ?? d.int ?? d.double;
};
const isTrigger = (b) => /trigger$/i.test(b.type);

/** `log(line)` gets what handlers log. `storage` (blobs, queues, table(name)) is where bindings read and write. */
export function createFunctionsHost({ storage = null, log = () => {} } = {}) {
  const functions = new Map();
  let model = null;
  const invocations = [];

  const core = {
    version: '1.0.0-lab',
    setProgrammingModel: (m) => (model = m),
    getProgrammingModel: () => model,
    registerHook: () => ({ dispose() {} }),
    registerFunction(metadata, callback) {
      if (functions.has(metadata.name)) throw new Error(`A function named "${metadata.name}" is already registered.`);
      functions.set(metadata.name, {
        name: metadata.name,
        bindings: metadata.bindings,
        trigger: Object.values(metadata.bindings).find(isTrigger),
        callback,
      });
      return { dispose: () => functions.delete(metadata.name) };
    },
    getCodeCapabilities: () => ({}),
    log: (level, category, message) => log(`[${level}] ${message}`),
  };
  globalThis.__offerpathFunctionsHost = core;

  /** `{name}` in a binding's path, from the trigger's own values. */
  const fill = (text, values) =>
    String(text).replace(/\{([\w-]+)\}/g, (all, name) =>
      name === 'rand-guid' ? randomUUID() : name === 'DateTime' ? new Date().toISOString() : (values[name] ?? all));

  async function writeOutput(binding, value, values) {
    if (value === undefined || value === null) return;
    if (!storage) throw new Error('This check has no storage for output bindings.');
    if (binding.type === 'queue') {
      for (const m of Array.isArray(value) ? value : [value]) {
        const queue = storage.queues.getQueueClient(binding.queueName);
        await queue.createIfNotExists();
        await queue.sendMessage(Buffer.from(typeof m === 'string' ? m : JSON.stringify(m)).toString('base64'));
      }
    } else if (binding.type === 'blob') {
      const [container, ...rest] = fill(binding.path, values).split('/');
      const body = Buffer.isBuffer(value) ? value : Buffer.from(typeof value === 'string' ? value : JSON.stringify(value));
      const c = storage.blobs.getContainerClient(container);
      await c.createIfNotExists();
      await c.getBlockBlobClient(rest.join('/')).upload(body, body.length);
    } else if (binding.type === 'table') {
      const table = storage.table(binding.tableName);
      await table.createTable();
      for (const e of Array.isArray(value) ? value : [value]) {
        const { PartitionKey, RowKey, partitionKey = PartitionKey, rowKey = RowKey, ...fields } = e;
        await table.createEntity({ partitionKey, rowKey, ...fields });
      }
    } else throw new Error(`This lab's host has no "${binding.type}" output.`);
  }

  async function readInput(binding, values) {
    if (binding.type !== 'blob' || !storage) throw new Error(`This lab's host has no "${binding.type}" input.`);
    const [container, ...rest] = fill(binding.path, values).split('/');
    try {
      return await storage.blobs.getContainerClient(container).getBlobClient(rest.join('/')).downloadToBuffer();
    } catch (e) {
      if (e.statusCode === 404) return null;
      throw e;
    }
  }

  /** Runs one function: `{ result (typed), error, context }`. Outputs are written only when the handler succeeded. */
  async function invoke(fn, data, { metadata = {}, values = {} } = {}) {
    const inputs = [{ name: fn.trigger.name, data }];
    for (const b of Object.values(fn.bindings)) {
      if (b.direction !== 'in' || isTrigger(b)) continue;
      const v = await readInput(b, values);
      inputs.push({ name: b.name, data: v === null ? null : typed(v) });
    }
    const call = { invocationId: randomUUID(), state: 'invocation', metadata: { name: fn.name, bindings: Object.fromEntries(Object.entries(fn.bindings)) } };
    const record = { functionName: fn.name, invocationId: call.invocationId, logs: [] };
    invocations.push(record);
    // The library looks bindings up by their key; the inputs carry the same keys.
    const byKey = Object.entries(fn.bindings);
    for (const i of inputs) i.name = byKey.find(([, b]) => b.name === i.name)?.[0] ?? i.name;
    const im = model.getInvocationModel({
      ...call,
      request: {
        invocationId: call.invocationId,
        inputData: inputs,
        triggerMetadata: Object.fromEntries(Object.entries(metadata).map(([k, v]) => [k, typed(v)])),
        traceContext: { traceParent: `00-${randomUUID().replaceAll('-', '')}-${randomUUID().replaceAll('-', '').slice(0, 16)}-01`, traceState: '', attributes: {} },
        retryContext: null,
      },
      log(level, category, message) {
        record.logs.push(message);
        log(`${level === 'information' ? '' : `[${level}] `}${message}`);
      },
    });
    try {
      const { context, inputs: args } = await im.getArguments();
      const value = await im.invokeFunction(context, args, fn.callback);
      const response = await im.getResponse(context, value);
      for (const out of response.outputData ?? []) await writeOutput(fn.bindings[out.name], plain(out.data), values);
      const ret = fn.bindings.$return;
      if (ret && ret.type !== 'http') await writeOutput(ret, plain(response.returnValue), values);
      record.ok = true;
      return { result: response.returnValue };
    } catch (error) {
      record.ok = false;
      record.error = error;
      return { error };
    }
  }

  const triggersOf = (type) => [...functions.values()].filter((f) => f.trigger.type.toLowerCase() === type.toLowerCase());

  const host = {
    functions,
    invocations,
    key: KEY,
    /** A request to the function app: `{ status, headers, body (text), json }`. */
    async http(method, path, { body, headers = {}, key } = {}) {
      const url = new URL(path, 'https://func-files-dev.azurewebsites.net');
      if (!url.pathname.startsWith('/api/')) return { status: 404, headers: {}, body: '' };
      const rel = url.pathname.slice('/api/'.length);
      const hits = triggersOf('httpTrigger')
        .map((fn) => ({ fn, params: matchRoute(fn.trigger.route || fn.name, rel) }))
        .filter((h) => h.params);
      // Azure answers 404 when no function takes this method on this route.
      const hit = hits.find((h) => (h.fn.trigger.methods?.length ? h.fn.trigger.methods : ['GET', 'POST']).some((m) => m.toUpperCase() === method.toUpperCase()));
      if (!hit) return { status: 404, headers: {}, body: '' };
      const level = String(hit.fn.trigger.authLevel ?? 'anonymous').toLowerCase();
      if (level !== 'anonymous' && (key ?? headers['x-functions-key'] ?? url.searchParams.get('code')) !== KEY) return { status: 401, headers: {}, body: '' };
      const bytes = body === undefined ? undefined : Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
      const all = { ...(body !== undefined && typeof body === 'object' && !Buffer.isBuffer(body) ? { 'content-type': 'application/json' } : {}), ...headers };
      const { result, error } = await invoke(
        hit.fn,
        { http: { method: method.toUpperCase(), url: url.href, headers: all, params: hit.params, query: Object.fromEntries(url.searchParams), ...(bytes ? { body: { bytes } } : {}) } },
        { values: hit.params },
      );
      if (error) return { status: 500, headers: {}, body: '', error };
      const r = result?.http;
      if (!r) return { status: 204, headers: {}, body: '' };
      const text = r.body?.bytes ? Buffer.from(r.body.bytes).toString('utf8') : (r.body?.string ?? '');
      let json;
      try {
        json = JSON.parse(text);
      } catch {
        /* not JSON */
      }
      return { status: Number(r.statusCode), headers: r.headers ?? {}, body: text, json };
    },
    /** One round of every storage queue trigger: takes what is visible, runs it, deletes or poisons. */
    async queueTick() {
      let handled = 0;
      for (const fn of triggersOf('queueTrigger')) {
        const queue = storage.queues.getQueueClient(fn.trigger.queueName);
        if (!(await queue.exists())) continue;
        const { receivedMessageItems } = await queue.receiveMessages({ numberOfMessages: 16, visibilityTimeout: 600 });
        await Promise.all(
          receivedMessageItems.map(async (m) => {
            handled++;
            const decoded = Buffer.from(m.messageText, 'base64');
            const encoded = decoded.toString('base64') === m.messageText;
            const text = decoded.toString('utf8');
            let values = {};
            try {
              const v = JSON.parse(text);
              if (v && typeof v === 'object') values = v;
            } catch {
              /* a plain text message */
            }
            if (!encoded) log(`[error] The message in ${fn.trigger.queueName} is not Base64: ${m.messageText.slice(0, 60)}`);
            const { error } = encoded
              ? await invoke(fn, { string: text }, {
                  metadata: { Id: m.messageId, DequeueCount: m.dequeueCount, PopReceipt: m.popReceipt, InsertionTime: m.insertedOn.toISOString() },
                  values: { ...values, queueTrigger: text, id: values.id ?? m.messageId },
                })
              : { error: new Error('Message decoding has failed! Check MessageEncoding settings.') };
            if (!error) return queue.deleteMessage(m.messageId, m.popReceipt);
            if (m.dequeueCount < MAX_DEQUEUE) return queue.updateMessage(m.messageId, m.popReceipt, m.messageText, 0);
            const poison = storage.queues.getQueueClient(`${fn.trigger.queueName}-poison`);
            await poison.createIfNotExists();
            await poison.sendMessage(m.messageText);
            return queue.deleteMessage(m.messageId, m.popReceipt);
          }),
        );
      }
      return handled;
    },
    /** Queue rounds until nothing is left: how many messages were handled. */
    async drain(max = 40) {
      let total = 0;
      for (let i = 0; i < max; i++) {
        const n = await host.queueTick();
        if (!n) return total;
        total += n;
      }
      return total;
    },
    /** Runs a function by its name with a value as its trigger input. */
    async run(name, input, options) {
      const fn = functions.get(name);
      if (!fn) throw new Error(`There is no function "${name}".`);
      const { result, error } = await invoke(fn, typed(input), options);
      return { value: plain(result), error };
    },
  };
  return host;
}
