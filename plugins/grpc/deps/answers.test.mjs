// Wrong and alternative answers for the gRPC lab, run through the real Node
// helper. `plugins:verify` proves that each solution passes and each starter
// fails; this proves that the checks judge behaviour:
//   - the solution with ONE hole in it is red, on the check that is about it;
//   - another correct way to write a step (deps/answers/<lesson>.<step>.ok-*.js) is green.
//
//   node scripts/playgrounds/build-packs.mjs grpc --install
//   node --test plugins/grpc/deps/answers.test.mjs   (not together with harness.test.mjs: a starting helper clears runs/)
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { startHelper } from '@offerpath/playgrounds/node-helper/client';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const repo = join(root, '..', '..');

/** step → [what is wrong, the red check's label, text to find in the solution, its replacement] */
const WRONG = {
  'choosing.long-poll': [
    ['it waits for ever', /After 25 seconds/, 'const PATIENCE_MS = 25_000', 'const PATIENCE_MS = 90_000'],
    ['a browser that left still counts', /goes away/, "    res.on('close', leave);\n", ''],
    ['the timer of an answered request runs on', /No timer stays behind/, '      clearTimeout(timer);\n', ''],
  ],
  'sse.event-stream': [
    ['the headers wait for the first event', /headers come at once/, '    res.flushHeaders();\n', ''],
    ['a line break ends the data', /two lines/, ".split('\\n')", ".split('\\u0000')"],
    ['the timer outlives the browser', /no timer stays/, '      clearInterval(timer);\n', ''],
  ],
  'sse.last-event-id': [
    ['no ids', /carries its id/, 'id: ${event.id}\\n', ''],
    ['read first, subscribe later', /not lost/, 'collected ? collected.push(event) : send(event)', 'collected ? null : send(event)'],
    ['nothing filters duplicates', /is sent once/, '    if (event.id <= sent) return;\n', ''],
    ['a hole is hidden', /can’t reach back/, "else res.write('event: reset\\ndata: {}\\n\\n');", ''],
    ['the subscription stays', /subscription/, "  res.on('close', stop);\n", ''],
  ],
  'websocket.handshake': [
    ['the hash goes through hex', /standard’s own example/, ".digest('base64')", ".digest('hex')"],
    ['any version is accepted', /Version 8/, "req.headers['sec-websocket-version'] !== '13'", 'false'],
    ['the refused connection stays open', /No key/, "    answer(socket, ['HTTP/1.1 400 Bad Request', 'Connection: close']);\n    return socket.end();", "    return answer(socket, ['HTTP/1.1 400 Bad Request', 'Connection: close']);"],
  ],
  'websocket.messages': [
    ['no error listener: one large message ends the process', /Nothing crashes/, "    ws.on('error', (error) => console.error('socket', error.message));\n", ''],
    ['the prototype counts as a handler', /UNKNOWN_TYPE/, '!Object.hasOwn(handlers, type)', '!handlers[type]'],
    ['the default size limit', /1009/, ', maxPayload: MAX_BYTES', ''],
    ['the reason reaches the client', /without the internal reason/, "reply({ id, error: 'FAILED' })", 'reply({ id, error: error.message })'],
  ],
  'websocket.auth': [
    ['a ticket works twice', /second time/, '    tickets.delete(ticket);\n', ''],
    ['a ticket never expires', /31/, '&& Date.now() <= found.expires ', ''],
    ['the origin is not checked', /Another website/, "    if (!origins.includes(req.headers.origin)) return refuse(socket, 403, 'Forbidden');\n", ''],
    ['the beginning of the origin is enough', /similar name/, '!origins.includes(req.headers.origin)', '!origins.some((o) => req.headers.origin?.startsWith(o))'],
    ['only the last connection is closed', /both of her connections/, 'connections.get(userId) ?? new Set()', 'new Set()'],
  ],
  'reconnect.heartbeat': [
    ['close waits for an answer', /at most 60 seconds/, 'ws.terminate()', 'ws.close()'],
    ['nobody listens to the pong', /stay connected/, "    ws.on('pong', () => silent.delete(ws));\n", ''],
    ['the timer runs on', /timer stops/, "  wss.on('close', () => clearInterval(timer));\n", ''],
  ],
  'reconnect.backoff': [
    ['no limit', /always 30 seconds/, 'Math.min(MAX_MS, FIRST_MS * 2 ** failures)', 'FIRST_MS * 2 ** failures'],
    ['no jitter', /random\(\) = 0\.5/, 'random() * limit', 'limit'],
    ['each opened connection is a success', /drops everybody/, 'openedAt !== null && Date.now() - openedAt >= STABLE_MS', 'openedAt !== null'],
    ['it never recovers', /1 second again/, 'failures = 0;\n      const', ';\n      const'],
    ['it comes back after 4401', /4401 or 1008/, '[1008, 4401]', '[1008]'],
    ['a planned try survives close()', /while it waits/, '      clearTimeout(timer);\n', ''],
  ],
  'reconnect.resume': [
    ['the lost confirmation means two orders', /confirmation got lost/, '    if (handled.has(id)) return;\n', ''],
    ['the outbox is never emptied', /nothing old is sent again|gets what he missed/, "if (message.type === 'ack') outbox.delete(message.id);", "if (message.type === 'ack') outbox.delete(message.id) && outbox.set(message.id + 'x', 'again');"],
    ['offline messages are dropped', /without a connection/, 'for (const [id, text] of outbox)', 'for (const [id, text] of [])'],
    ['it always starts from the beginning', /gets what he missed/, 'log.slice(message.after)', 'log.slice(log.length)'],
  ],
  'many-clients.rooms': [
    ['nobody asks for permission', /FORBIDDEN/, '!mayJoin(user, room)', 'false'],
    ['empty rooms stay', /no room is left/, '      if (people.size === 0) rooms.delete(room);\n', ''],
    ['a closed connection stays in its rooms', /connection breaks/, "    ws.on('close', () => [...mine].forEach(leave));\n", ''],
    ['the sender hears himself', /Ana writes/, 'if (other !== ws) ', ''],
  ],
  'many-clients.slow-client': [
    ['old positions are kept in a list', /flooded/, 'client.newest.set(position.courier, position)', 'client.newest.set(client.newest.size, position)'],
    ['nobody looks again when there is room', /reads again: it ends/, 'if (!error) flush(client);', ''],
    ['close waits in the full buffer', /connection is ended/, 'ws.terminate()', 'ws.close()'],
    ['ended much too early', /may still come back/, 'MAX_STUCK_MS = 30_000', 'MAX_STUCK_MS = 5_000'],
  ],
  'many-clients.many-servers': [
    ['sent directly and published', /exactly once/, "if (type === 'say') bus.publish(`room:${room}`, text);", "if (type === 'say') (deliver(room, text), bus.publish(`room:${room}`, text));"],
    ['"joined" comes before the subscription', /right after "joined"/, '      await entry.subscribed;\n      ws.send', '      ws.send'],
    ['it never unsubscribes', /unsubscribes/, 'if (!rooms.has(room)) await bus.unsubscribe(`room:${room}`);', ''],
  ],
  'protobuf.first-message': [
    ['money in 32 bits', /64 bits/, 'int64 total_cents', 'int32 total_cents'],
    ['both targets at once', /one oneof/, '  oneof target {\n    string address = 7;\n    string pickup_point = 8;\n  }', '  string address = 7;\n  string pickup_point = 8;'],
    ['the import is missing', /\.proto compiles/, 'import "google/protobuf/timestamp.proto";\n', ''],
    ['the enum starts with a real state', /\.proto compiles/, 'ORDER_STATUS_UNSPECIFIED = 0;\n', ''],
  ],
  'protobuf.by-hand': [
    ['signed shift', /two billion/, 'n >>>= 7', 'n >>= 7'],
    ['the length counts letters', /more than one byte/, 'varint(bytes.length)', 'varint(text.length)'],
    ['the length is one byte', /200 bytes/, '...varint(bytes.length)', 'bytes.length & 255'],
    ['the tag is one byte', /field 16/, 'varint(number * 8 + wireType)', '[(number * 8 + wireType) & 255]'],
    ['defaults are written', /not written at all/, "(value ? [...tag(number, VARINT), ...varint(Number(value))] : [])", '[...tag(number, VARINT), ...varint(Number(value ?? 0))]'],
  ],
  'protobuf.presence': [
    ['no presence', /are different now/, 'optional int32 quantity', 'int32 quantity'],
    ['0 is treated as missing', /quantity 0 is a value/, 'update.quantity ?? item.quantity', 'update.quantity || item.quantity'],
    ['a number was changed', /keep their numbers/, 'optional string note = 3', 'optional string note = 4'],
  ],
  'evolving.evolve': [
    ['the number of phone is used again', /\.proto compiles/, 'string courier_note = 7', 'string courier_note = 3'],
    ['the number is free, and used again', /phone number of an old message/, '  reserved 3;\n  reserved "phone";\n\n  string id = 1;', '  string id = 1;\n  string door_code = 3;'],
    ['the rename got a new number', /New code reads an old message/, 'string customer_name = 2', 'string customer_name = 8'],
    ['the type was changed in place', /New code reads|old price|\.proto/, 'double price = 4', 'int64 price = 4'],
    ['the name is not reserved', /So is the name/, '  reserved "phone";\n', ''],
  ],
  'first-service.service': [
    ['the loader has no options', /arrives exactly/, "'orders.proto', OPTIONS", "'orders.proto'"],
    ['the asked port comes back', /the port it listens on/, 'resolve({ server, port })', 'resolve({ server, port: 0 })'],
    ['only one method is served', /CreateOrder creates/, '    async CreateOrder(call, callback) {\n      const { customer, totalCents } = call.request;\n      callback(null, await store.create({ customer, totalCents }));\n    },\n', ''],
  ],
  'first-service.errors': [
    ['a foreign code goes out', /gRPC number/, 'error instanceof StatusError', "typeof error.code === 'number'"],
    ['no look at the state', /delivered order/, "order.status === 'DELIVERED'", 'false'],
    ['nothing in the log', /in your log/, '  console.error(error);\n', ''],
    ['the store’s text goes out', /UNAVAILABLE/, "'The order store is not reachable.'", 'error.message'],
  ],
  'streams.watch': [
    ['a cancelled caller keeps its listener', /A client cancels/, "      call.on('cancelled', stop);\n", ''],
    ['destroy sends nothing', /NOT_FOUND/, "call.emit('error', {", 'call.destroy({'],
    ['the stream never ends', /After DELIVERED/, '        call.end();\n', ''],
    ['the first state is missing', /comes first/, '      send(order);\n', ''],
  ],
  'streams.export': [
    ['write’s answer is ignored', /doesn’t read/, "if (!call.write(order)) await once(call, 'drain', { signal: gone.signal });", 'call.write(order);'],
    ['drain never comes for a caller who left', /cursor is closed/, ", { signal: gone.signal }", ''],
    ['half an export looks whole', /in the middle/, "call.emit('error', { code: status.INTERNAL, details: 'The export broke off.' });", 'call.end();'],
  ],
  'streams.import': [
    ['the end is enough', /cancels after three rows/, 'total !== count || rows.length === 0', 'rows.length === 0'],
    ['only good rows are counted', /positions of the bad ones/, '        count += 1;\n        const { sku, quantity } = message.item;\n        if (sku && quantity > 0) rows.push', '        const { sku, quantity } = message.item;\n        if (sku && quantity > 0) ++count && rows.push'],
    ['a failed save is not caught', /Saving fails/, 'await store.saveAll(rows);', 'store.saveAll(rows).catch(() => {});'],
  ],
  'streams.follow': [
    ['one wrong order ends everything', /stream goes on/, "return call.write({ problem: { id, text: 'There is no such order.' } })", "return call.emit('error', new Error('There is no such order.'))"],
    ['a half-close ends the stream', /still follows two orders/, 'clientDone && followed.size === 0', 'clientDone'],
    ['followed twice, told twice', /comes once/, '        if (followed.has(id)) return;\n        const order', '        const order'],
    ['listeners stay after a cancel', /no listener is left/, "      call.on('cancelled', () => [...followed.keys()].forEach(unfollow));\n", ''],
  ],
  'calls.deadline': [
    ['the parent’s deadline is not passed on', /only 150 ms|cancels/, '{ deadline, parent }', '{ deadline }'],
    ['one after the other', /same time/, "await call(orders, 'GetOrder', { id }, { timeoutMs: 2000, parent })", "(await level, await call(orders, 'GetOrder', { id }, { timeoutMs: 2000, parent }))"],
    ['no page without the stock', /stock is too slow/, '.catch((error) => {\n        console.warn', '.catch((error) => {\n        throw error;\n        console.warn'],
  ],
  'calls.interceptor': [
    ['a caller names himself', /is still Ben/, "            metadata.remove('x-user');\n", "            if (metadata.get('x-user').length) return pass(metadata);\n"],
    ['the open method believes x-user', /Ping is open/, "            metadata.remove('x-user');\n            if (open.includes(method.path)) return pass(metadata);", "            if (open.includes(method.path)) return pass(metadata);\n            metadata.remove('x-user');"],
    ['the token is read once', /was renewed/, '  return (options, nextCall) =>\n    new grpc', '  const token = getToken();\n  getToken = () => token;\n  return (options, nextCall) =>\n    new grpc'],
    ['the prefix is not needed', /without "Bearer"/, "header.startsWith('Bearer ') ? verify(header.slice(7)) : null", "verify(header.replace('Bearer ', ''))"],
  ],
  'calls.retry': [
    ['writes are repeated', /one attempt only/, "{ name: [{ service }], timeout: '5s' }", "{ name: [{ service }], timeout: '5s', retryPolicy: { maxAttempts: 2, initialBackoff: '0.1s', maxBackoff: '1s', backoffMultiplier: 2, retryableStatusCodes: ['UNAVAILABLE'] } }"],
    ['four retries are five attempts', /after 4 attempts/, 'maxAttempts: 4', 'maxAttempts: 5'],
    ['no limit for reads', /over after 2 seconds/, "      timeout: '2s',\n", ''],
  ],
  'running.balance': [
    ['one server gets everything', /spread evenly/, "  loadBalancingConfig: [{ round_robin: {} }],\n", ''],
    ['nobody asks a silent server', /goes silent/, "    'grpc.keepalive_time_ms': 10_000,\n    'grpc.keepalive_timeout_ms': 5_000,\n", ''],
  ],
  'running.health': [
    ['an unknown service is serving', /NOT_FOUND/, "else callback({ code: status.NOT_FOUND, details: 'Unknown service.' });", "else callback(null, { status: 'SERVING' });"],
    ['no time for the load balancer', /still gets its answer/, '  await new Promise((resolve) => setTimeout(resolve, drainMs));\n', ''],
    ['the stream holds up the deploy', /stream is ended as well/, 'server.forceShutdown()', '{}'],
    ['the timer runs on', /nothing running/, '  clearTimeout(timer);\n', ''],
  ],
  'browsers.gateway': [
    ['any method of the client', /didn’t open/, 'METHODS[req.url]', "req.url.split('/').pop()"],
    ['the token stays behind', /token/, "    if (req.headers.authorization) metadata.set('authorization', req.headers.authorization);\n", ''],
    ['the service works for nobody', /browser leaves/, "    res.on('close', () => call.cancel());\n", ''],
    ['the message has a number in front', /details as its message/, 'message: error.details', 'message: error.message'],
  ],
  'browsers.grpc-web': [
    ['a missing status looks fine', /No trailers/, "  throw failure('The answer broke off.', UNAVAILABLE);\n", ''],
    ['the length is one byte', /70,000/, 'rest.readUInt32BE(1)', 'rest[4]'],
    ['the message stays encoded', /Status 5/, "decodeURIComponent(trailers['grpc-message'] ?? '')", "trailers['grpc-message']"],
    ['only one frame per chunk', /one chunk|every single byte/, 'while (rest.length >= HEADER)', 'if (rest.length >= HEADER) for (const _ of [1])'],
  ],
  'webhooks.receive': [
    ['the JSON is written again', /genuine event/, '.update(body)', '.update(JSON.stringify(JSON.parse(body)))'],
    ['an old request is good for ever', /5 minutes/, '  if (!(age <= TOLERANCE_S)) return false;\n', ''],
    ['the id stays after a failure', /id is released|gets through/, '      await seen.release(event.id);\n', ''],
    ['lengths are not compared', /changed: 401/, 'a.length === b.length && timingSafeEqual(a, b)', 'timingSafeEqual(a, b)'],
    ['only the first secret', /old secret/, 'secrets.some(', 'secrets.slice(0, 1).some('],
  ],
  'webhooks.deliver': [
    ['redirects are followed', /redirect/, "      redirect: 'manual',\n", ''],
    ['one signature for all attempts', /fresh time/, "'x-signature': sign(body, secret)", "'x-signature': (globalThis.once ??= sign(body, secret))"],
    ['no time limit', /never answers/, '      signal: AbortSignal.timeout(TIMEOUT_MS),\n', ''],
    ['410 is a normal failure', /410/, '    if (status === 410) return { delivered: false, attempts, gone: true };\n', ''],
  ],
  'testing-choosing.write-the-test': [
    ['the code is not looked at', /UNKNOWN/, 'assert.deepEqual(result, { messages: [], code: status.NOT_FOUND })', 'assert.deepEqual(result.messages, [])'],
    ['nobody counts the listeners', /keeps its listener/, '    assert.equal(orders.listeners(), 0);\n', ''],
    ['a test that is wrong itself', /pass with the right server/, "messages: ['DELIVERED'], code: status.OK", "messages: ['DELIVERED', 'DELIVERED'], code: status.OK"],
  ],
  'project.backend': [
    ['a repeated report is a new update', /same report again/, '    if (known) return callback(null, { version: known });\n', ''],
    ['the repeated last report is refused', /repeated last report/, '    const known = order.reports.get(reportId);\n    if (known) return callback(null, { version: known });\n    if (order.updates.at(-1)?.status', "    const known = order.reports.get(reportId);\n    if (known && order.updates.at(-1)?.status !== 'DELIVERED') return callback(null, { version: known });\n    if (order.updates.at(-1)?.status"],
    ['it always starts at 1', /after 1 only/, 'order.updates.slice(after)', 'order.updates'],
    ['a watcher that left is counted', /watching\(\) is 1/, '      open -= 1;\n', ''],
  ],
  'project.edge': [
    ['the browser hears of the restart', /hears nothing/, 'if (code === status.UNAVAILABLE)', 'if (false)'],
    ['it starts from the beginning again', /what was missed comes/, '        entry.version = update.version;\n', ''],
    ['streams of a browser that left', /browser disappears/, "    ws.on('close', () => [...orders.keys()].forEach(untrack));\n", ''],
    ['a planned try survives', /leaves while the service is down/, '      clearTimeout(entry.timer);\n', ''],
    ['nobody asks for permission', /FORBIDDEN/, '!mayTrack(user, orderId)', 'false'],
  ],
  'project.survive': [
    ['a status change is replaced', /every status change/, ' && last.status === message.status', ''],
    ['nobody looks again', /there is room again/, '(error) => error || flush()', '() => {}'],
    ['it comes back after done', /`done` comes once/, '      if (isDone) return;\n', ''],
    ['it shows what it has seen already', /seen already/, 'message.version > version', 'message.version > 0'],
  ],
};

/** lesson.step → its folder, by the names after the numbers; the lesson's id is in lesson.md. */
const folders = new Map();
for (const lesson of readdirSync(join(root, 'lessons'))) {
  const dir = join(root, 'lessons', lesson);
  const id = /^id: (.+)$/m.exec(readFileSync(join(dir, 'lesson.md'), 'utf8'))[1].trim();
  if (!existsSync(join(dir, 'steps'))) continue;
  for (const step of readdirSync(join(dir, 'steps'))) folders.set(`${id}.${step.replace(/^\d+-/, '')}`, join(dir, 'steps', step));
}
const read = (...path) => readFileSync(join(...path), 'utf8').replaceAll('\r\n', '\n');
const solutionOf = (key) => read(folders.get(key), readdirSync(folders.get(key)).find((n) => n.startsWith('solution.')));
const extraOf = (key) =>
  Object.fromEntries(
    readdirSync(folders.get(key))
      .filter((n) => !/^(?:starter|solution)\.|^checks\.js$|^variants$/.test(n))
      .map((n) => [n, read(folders.get(key), n)]),
  );

describe('answers to the gRPC lab', { concurrency: 2 }, () => {
  let helper;
  before(async () => {
    const pin = JSON.parse(readFileSync(join(repo, 'plugins', 'runtime-node.json'), 'utf8'));
    const platform = `${process.platform}-${process.arch}`;
    const pinned = join(repo, '.cache', 'playground-packs', `node-v${pin.version}-${platform}`, pin.builds[platform].binary);
    helper = await startHelper({ node: existsSync(pinned) ? pinned : process.execPath, roots: [root] });
  });
  after(() => helper.stop());
  const run = (key, code) =>
    helper.run({
      root,
      content: root,
      harness: 'harness/index.mjs',
      timeoutMs: 20_000,
      memoryMb: 256,
      setupTimeoutMs: 60_000,
      step: { id: 's', key, title: key, check: { type: 'script' }, starter: '', solution: '', checks: read(folders.get(key), 'checks.js'), extra: extraOf(key) },
      code,
    });
  const red = (r) => r.checks.filter((c) => !c.ok).map((c) => c.label);

  it('has a wrong answer for every step', () => {
    assert.deepEqual([...folders.keys()].filter((key) => !WRONG[key]), []);
  });
  it('ships the solutions of the project’s first steps to the later ones', () => {
    const service = solutionOf('project.backend').split('// ==== file: service.js ====\n')[1];
    assert.equal(extraOf('project.edge')['service.js'], service);
    assert.equal(extraOf('project.survive')['service.js'], service);
    const edge = extraOf('project.survive')['edge.js'].replace("import { createSender } from './sender.js';\n\n", '').replace('const { send } = createSender(ws);', 'const send = (message) => ws.send(JSON.stringify(message));');
    assert.equal(edge, solutionOf('project.edge'));
  });
  for (const [key, list] of Object.entries(WRONG))
    for (const [name, label, find, replacement] of list)
      it(`${key}: ${name}`, async () => {
        const solution = solutionOf(key);
        assert.ok(solution.includes(find), 'The solution has changed: this text is not in it.');
        const r = await run(key, solution.replace(find, () => replacement));
        assert.ok(red(r).some((l) => label.test(l)), `Red: ${JSON.stringify(red(r))}`);
      });
  for (const name of readdirSync(join(here, 'answers'))) {
    const [lesson, step, other] = name.split('.');
    it(`${lesson}.${step}: another right answer (${other.slice(3)})`, async () => {
      const r = await run(`${lesson}.${step}`, read(here, 'answers', name));
      assert.deepEqual(r.checks.filter((c) => !c.ok).map((c) => `${c.label}: ${c.message}`), []);
      assert.equal(r.passed, true);
    });
  }
});
