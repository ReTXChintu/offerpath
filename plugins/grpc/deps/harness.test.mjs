// Tests for the gRPC plugin's harness: real traffic on a virtual clock, the
// network that breaks on purpose, the .proto reader, and whole checks through
// the real Node helper with only the variables the desktop passes on. What the
// predict steps and the lessons say about grpc-js is asserted here too.
//
//   node scripts/playgrounds/build-packs.mjs grpc --install
//   node --test plugins/grpc/deps/harness.test.mjs
//
// (In deps/, so the app doesn't ship it with the plugin's files.)
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { startHelper } from '@offerpath/playgrounds/node-helper/client';

import { createClock } from '../harness/clock.mjs';
import { splitFiles } from '../harness/files.mjs';
import { createLine } from '../harness/net.mjs';
import { EventSource, listen, serve } from '../harness/web.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(root, '..', '..');
// The pack is found from the plugin's folder, as it is for the harness.
const { readProtos, messagesOf } = await import('../harness/proto.mjs');
const { grpc, packageOf, bind, createClient, LOADER } = await import('../harness/rpc.mjs');
const { openSocket } = await import('../harness/sockets.mjs');
const { WebSocketServer } = await import(pathToFileURL(join(root, 'node_modules', 'ws', 'index.js')).href);

/** A test with a fresh clock behind the globals. */
const withClock = (fn) => async () => {
  const clock = createClock();
  const undo = clock.install();
  try {
    await fn(clock);
  } finally {
    undo();
  }
};
const proto = (body) => `syntax = "proto3";\npackage a.v1;\n${body}`;
const ORDERS = `service Orders {
  rpc Get (Req) returns (Res);
  rpc Watch (Req) returns (stream Res);
  rpc Import (stream Req) returns (Res);
}
message Req { string id = 1; }
message Res { string id = 1; int64 cents = 2; }`;

describe('several files in one editor', () => {
  it('splits at the markers and keeps the line numbers', () => {
    const files = splitFiles('// ==== file: a.proto ====\nsyntax = "proto3";\n\n// ==== file: b.js ====\nlet x;\n', 'main.js');
    assert.deepEqual(files.map((f) => f.name), ['a.proto', 'b.js']);
    assert.equal(files[0].text.split('\n')[1], 'syntax = "proto3";');
    assert.equal(files[1].text.split('\n')[4], 'let x;');
  });
  it('is one file without a marker', () => {
    assert.deepEqual(splitFiles('let x;', 'main.js'), [{ name: 'main.js', text: 'let x;' }]);
  });
});

describe('the .proto reader', () => {
  const errorOf = (text) => {
    try {
      readProtos([{ name: 'a.proto', text }]);
      return null;
    } catch (e) {
      assert.equal(e.name, 'ProtoError', String(e.stack));
      return `${e.line}: ${e.message}`;
    }
  };
  const MISTAKES = [
    ['message A {}', /^1: .*syntax = "proto3"/],
    ['syntax = "proto2";', /^1: This lab uses proto3/],
    [proto('message A {\n  string id = 1\n  string b = 2;\n}'), /^4: Expected ";"/],
    [proto('message A {\n  string id;\n}'), /^4: Missing field number/],
    [proto('message A {\n  id = 1;\n}'), /^4: Expected field name/],
    [proto('message A {\n  string id = 1;\n  string b = 1;\n}'), /^5: Field number 1 has already been used in "a\.v1\.A" by field "id"/],
    [proto('message A {\n  string id = 1;\n  string id = 2;\n}'), /^5: "id" is already defined/],
    [proto('message A {\n  string id = 0;\n}'), /^4: Field numbers must be positive/],
    [proto('message A {\n  string id = 19500;\n}'), /^4: Field numbers 19000 through 19999/],
    [proto('message A {\n  reserved 2, 5 to 7;\n  string id = 6;\n}'), /^5: Field "id" uses reserved number 6/],
    [proto('message A {\n  reserved "id";\n  string id = 6;\n}'), /^5: Field name "id" is reserved/],
    [proto('message A {\n  reserved id;\n}'), /^4: Reserved names must be string literals/],
    [proto('message A {\n  Ordr o = 1;\n}\nmessage Order {}'), /^4: "Ordr" is not defined\. Did you mean Order\?/],
    [proto('message A {\n  int o = 1;\n}'), /^4: "int" is not defined\. Did you mean int32 or int64\?/],
    [proto('message A {\n  google.protobuf.Timestamp at = 1;\n}'), /^4: .*not imported/],
    [proto('message A {\n  required string id = 1;\n}'), /^4: Required fields are not allowed/],
    [proto('message A {\n  map<double, string> m = 1;\n}'), /^4: Key in map fields/],
    [proto('message A {\n  repeated map<string, string> m = 1;\n}'), /^4: Field labels/],
    [proto('message A {\n  oneof x {\n    repeated string a = 1;\n  }\n}'), /^5: Fields in oneofs must not have labels/],
    [proto('message A {\n  oneof x {\n  }\n}'), /^4: Oneof must have at least one field/],
    [proto('enum E {\n  ONE = 1;\n}'), /^4: The first enum value must be zero/],
    [proto('enum E {\n  A = 0;\n}\nenum F {\n  A = 0;\n}'), /^7: "A" is already defined in "a\.v1".*siblings/],
    [proto('enum E {\n  A = 0;\n  B = 0;\n}'), /^5: "B" uses the same enum value/],
    [proto('service S {\n  rpc Get (string) returns (Nope);\n}'), /^4: "string" is not defined/],
    [proto('service S {\n  rpc Get (A) return (A);\n}\nmessage A {}'), /^4: Expected "returns"/],
    [proto('message A {\n  string id = 1;\n'), /^3: Reached end of input in message/],
    [proto('message A {}\nmessage A {}'), /^4: "A" is already defined/],
    [proto('import "other.proto";'), /^3: other\.proto: File not found/],
    [proto('mesage A {}'), /^3: Expected top-level statement/],
    [proto('message A { /* never closed'), /^3: End-of-file inside block comment/],
  ];
  it('says what is wrong, in protoc’s manner, on the learner’s line', () => {
    for (const [text, want] of MISTAKES) assert.match(String(errorOf(text)), want, text);
  });
  it('accepts what is right: nesting, comments, options, maps, hex numbers, names that are keywords', () => {
    const { root: r, trees } = readProtos([
      {
        name: 'a.proto',
        text: proto(`option java_package = "x"; // a comment
import "google/protobuf/timestamp.proto";
message A {
  message B { string message = 1; optional string stream = 2; }
  enum K { option allow_alias = true; NONE = 0; X = 1; Y = 1; reserved 9; }
  B b = 0x10; repeated B list = 2 [packed = false, deprecated = true];
  map<string, .a.v1.A.B> m = 3; K k = 4; google.protobuf.Timestamp at = 5;
  reserved 100 to max; reserved "old", "older";
  oneof choice { string x = 6; B y = 7; }
}
service S { option deprecated = false; rpc Do (A) returns (stream A.B) { option idempotency_level = NO_SIDE_EFFECTS; } }`),
      },
    ]);
    const A = messagesOf(trees)['a.v1.A'];
    assert.deepEqual(A.fields.find((f) => f.name === 'list').deprecated, true);
    assert.equal(A.fields.find((f) => f.name === 'b').number, 16);
    assert.ok(r.lookupType('a.v1.A.B'));
  });
  it('reads every .proto of the lab', () => {
    let count = 0;
    const walk = (dir) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, e.name);
        if (e.isDirectory()) walk(path);
        else if (/^(?:starter|solution)\.(?:js|proto)$/.test(e.name)) {
          const files = splitFiles(readFileSync(path, 'utf8'), 'main.js').filter((f) => f.name.endsWith('.proto'));
          if (!files.length) continue;
          assert.ok(readProtos(files).root, path);
          count++;
        }
      }
    };
    walk(join(root, 'lessons'));
    assert.ok(count > 20, `${count} files`);
  });
});

describe('real traffic on the virtual clock', () => {
  const start = async (clock, handlers) => {
    const { root: r } = readProtos([{ name: 'a.proto', text: proto(ORDERS) }]);
    const pkg = packageOf(r);
    const server = new grpc.Server();
    server.addService(pkg.a.v1.Orders.service, { Get: () => {}, Watch: () => {}, Import: () => {}, ...handlers });
    const port = (await clock.until(bind(server))).value;
    return { server, port, client: createClient(clock, pkg.a.v1.Orders, port) };
  };
  it(
    'gives gRPC calls their exact times: a slow answer, a deadline, a stream',
    withClock(async (clock) => {
      const s = await start(clock, {
        Get: (call, cb) => setTimeout(() => cb(null, { id: call.request.id, cents: '9007199254740993' }), 5000),
        Watch: async (call) => {
          for (const id of ['a', 'b', 'c']) {
            call.write({ id });
            await new Promise((r) => setTimeout(r, 1000));
          }
          call.end();
        },
      });
      const slow = (await clock.until(s.client.call('Get', { id: 'x' }))).value;
      assert.deepEqual([slow.at, slow.value], [5000, { id: 'x', cents: '9007199254740993' }]);
      const late = (await clock.until(s.client.call('Get', { id: 'x' }, { deadlineMs: 700 }))).value;
      assert.deepEqual([late.at, late.error.code], [700, 'DEADLINE_EXCEEDED']);
      const stream = s.client.open('Watch', { id: 'x' });
      await clock.until(stream.ended);
      assert.deepEqual(stream.messages.map((m) => m.at), [0, 1000, 2000]);
      assert.deepEqual([stream.status.code, stream.status.at], ['OK', 3000]);
      s.client.close();
      s.server.forceShutdown();
    }),
  );
  it(
    'behaves as the lessons say: destroy() tells the client nothing, `end` comes on a cancel too, `cancelled` after a good end',
    withClock(async (clock) => {
      const events = [];
      const s = await start(clock, {
        Watch: (call) => {
          call.on('cancelled', () => events.push(`cancelled ${call.request.id}`));
          if (call.request.id === 'destroy') call.destroy({ code: 5, details: 'no' });
          else if (call.request.id === 'emit') call.emit('error', { code: 5, details: 'no' });
          else call.end();
        },
        Import: (call) => {
          call.on('data', () => events.push('data'));
          call.on('end', () => events.push(`end, cancelled: ${call.cancelled}`));
          call.on('cancelled', () => events.push('cancelled'));
        },
      });
      const destroyed = s.client.open('Watch', { id: 'destroy' }, { deadlineMs: 3000 });
      await clock.until(destroyed.ended);
      assert.equal(destroyed.status.code, 'DEADLINE_EXCEEDED');
      const emitted = s.client.open('Watch', { id: 'emit' }, { deadlineMs: 3000 });
      await clock.until(emitted.ended);
      assert.equal(emitted.status.code, 'NOT_FOUND');
      events.length = 0;
      await clock.until(s.client.open('Watch', { id: 'fine' }).ended);
      await clock.advance(10);
      assert.deepEqual(events, ['cancelled fine']);
      events.length = 0;
      const upload = s.client.open('Import');
      upload.write({ id: 'one' });
      await clock.advance(10);
      upload.cancel();
      await clock.advance(10);
      assert.deepEqual(events, ['data', 'end, cancelled: false', 'cancelled']);
      s.client.close();
      s.server.forceShutdown();
    }),
  );
  it(
    'keeps working on a handler whose caller has given up (the step "Did it happen?")',
    withClock(async (clock) => {
      const created = [];
      const s = await start(clock, {
        Get: (call, cb) => setTimeout(() => (created.push(call.request.id), cb(null, {})), 2100),
      });
      for (let i = 0; i < 2; i++) {
        const r = (await clock.until(s.client.call('Get', { id: 'o1' }, { deadlineMs: 2000 }))).value;
        assert.equal(r.error.code, 'DEADLINE_EXCEEDED');
      }
      await clock.advance(5000);
      assert.deepEqual(created, ['o1', 'o1']);
      s.client.close();
      s.server.forceShutdown();
    }),
  );
  it(
    'runs the timers of a learner’s WebSocket listener on the clock, and the library’s own not',
    withClock(async (clock) => {
      const http = createServer();
      const wss = new WebSocketServer({ server: http });
      wss.on('connection', (ws) => setTimeout(() => ws.close(4000), 500));
      const port = (await clock.until(listen(http))).value;
      const from = clock.now();
      const closed = await clock.until(
        new Promise((resolve) => {
          const ws = new WebSocket(`ws://127.0.0.1:${port}`);
          ws.addEventListener('close', (e) => setTimeout(() => resolve(e.code), 60_000));
        }),
      );
      assert.deepEqual([closed.value, clock.now() - from], [4000, 60_500]);
      http.close();
    }),
  );
  it(
    'does not wait for a timer that was unref’d, and finds a promise that never settles',
    withClock(async (clock) => {
      setInterval(() => {}, 10_000).unref();
      setTimeout(() => {}, 300);
      assert.equal(clock.pending(), 1);
      const r = await clock.run();
      assert.deepEqual([r.idle, r.elapsed], [true, 300]);
      assert.equal((await clock.until(new Promise(() => {}))).stuck, true);
    }),
  );
});

describe('the network that breaks', () => {
  const world = async (clock) => {
    const http = createServer();
    const wss = new WebSocketServer({ server: http });
    const ends = [];
    wss.on('connection', (ws) => {
      ends.push(ws);
      ws.on('error', () => {});
      ws.on('message', (m) => ws.send(`echo ${m}`));
    });
    const line = (await clock.until(listen(http).then((port) => createLine(clock, port)))).value;
    const connect = async () => {
      const c = openSocket(clock, `ws://127.0.0.1:${line.port}`);
      await clock.until(c.ready);
      return c;
    };
    return { http, wss, line, ends, connect };
  };
  it(
    'cuts: both ends notice; freezes: nobody does; is down: nobody gets in',
    withClock(async (clock) => {
      const w = await world(clock);
      const a = await w.connect();
      a.send('hi');
      await clock.advance(10);
      assert.deepEqual(a.data(), ['echo hi']);
      w.line.cut();
      await clock.advance(10);
      assert.deepEqual([a.close.code, w.wss.clients.size], [1006, 0]);
      const b = await w.connect();
      w.line.freeze();
      b.send('anybody there?');
      await clock.advance(60_000);
      assert.deepEqual([b.close, b.messages.length, w.wss.clients.size], [null, 0, 1]);
      w.line.down();
      const c = await w.connect();
      assert.equal(c.open, false);
      assert.equal(w.line.tries.length, 3);
      assert.equal(w.line.opened.length, 2);
      w.line.up();
      assert.equal((await w.connect()).open, true);
      w.line.close();
      w.http.close();
    }),
  );
  it(
    'loses the replies only, and holds back what a slow client doesn’t read, to the byte',
    withClock(async (clock) => {
      const w = await world(clock);
      const a = await w.connect();
      w.line.loseReplies(true);
      a.send('one');
      await clock.advance(10);
      assert.equal(a.messages.length, 0);
      w.line.loseReplies(false);
      w.line.cut();
      const b = await w.connect();
      const end = w.ends.at(-1);
      w.line.slow(true);
      for (let i = 0; i < 10; i++) end.send('x'.repeat(1000));
      await clock.advance(1000);
      // Each message has a header of 4 bytes.
      assert.deepEqual([end.bufferedAmount, b.messages.length], [10_040, 0]);
      w.line.slow(false);
      await clock.advance(10);
      assert.deepEqual([end.bufferedAmount, b.messages.length], [0, 10]);
      w.line.close();
      w.http.close();
    }),
  );
  it(
    'has an EventSource that reconnects with the last id, and gives up on a wrong answer',
    withClock(async (clock) => {
      let n = 0;
      const web = (
        await clock.until(
          serve((req, res) => {
            n += 1;
            if (n === 3) return res.writeHead(204).end();
            res.writeHead(200, { 'content-type': 'text/event-stream' });
            res.end(`retry: 500\nid: ${n}\nevent: tick\ndata: a\ndata: b\n\ndata: not finished`);
          }, String),
        )
      ).value;
      const es = new EventSource(clock, web.url);
      await clock.advance(5000);
      assert.deepEqual(es.events.map((e) => [e.type, e.data, e.id, e.at]), [['tick', 'a\nb', '1', 0], ['tick', 'a\nb', '2', 500]]);
      assert.deepEqual(es.requests.map((r) => r.lastEventId), ['', '1', '2']);
      assert.equal(es.closed, true);
      web.server.close();
    }),
  );
});

describe('facts of the Protocol Buffers lessons', () => {
  const typeOf = (body, name) => readProtos([{ name: 'a.proto', text: proto(body) }]).root.lookupType(`a.v1.${name}`);
  it('-1 takes 11 bytes as int32 and 2 as sint32', () => {
    assert.equal(typeOf('message Move { int32 delta = 1; }', 'Move').encode({ delta: -1 }).finish().length, 11);
    assert.deepEqual([...typeOf('message Move { sint32 delta = 1; }', 'Move').encode({ delta: -1 }).finish()], [8, 1]);
  });
  it('an enum value the reader doesn’t know arrives as a number, with enums: String', () => {
    const New = typeOf('enum S { A = 0; B = 4; } message O { S status = 1; }', 'O');
    const Old = typeOf('enum S { A = 0; } message O { S status = 1; }', 'O');
    assert.equal(Old.toObject(Old.decode(New.encode({ status: 4 }).finish()), LOADER).status, 4);
  });
  it('protobufjs 7 drops a field it doesn’t know', () => {
    const New = typeOf('message O { string id = 1; string more = 2; }', 'O');
    const Old = typeOf('message O { string id = 1; }', 'O');
    const again = Old.encode(Old.decode(New.encode({ id: 'a', more: 'b' }).finish())).finish();
    assert.equal(New.decode(again).more, '');
  });
  it('a 64-bit number is an object without longs: String', () => {
    const T = typeOf('message O { int64 cents = 1; }', 'O');
    const bytes = T.encode(T.fromObject({ cents: '9007199254740993' })).finish();
    assert.equal(typeof T.toObject(T.decode(bytes), {}).cents, 'object');
    assert.equal(T.toObject(T.decode(bytes), LOADER).cents, '9007199254740993');
  });
});

describe('the harness through the Node helper', { concurrency: 2 }, () => {
  let helper;
  before(async () => {
    const pin = JSON.parse(readFileSync(join(repo, 'plugins', 'runtime-node.json'), 'utf8'));
    const platform = `${process.platform}-${process.arch}`;
    const pinned = join(repo, '.cache', 'playground-packs', `node-v${pin.version}-${platform}`, pin.builds[platform].binary);
    // What the desktop passes on: no TEMP, no home folder.
    const env = Object.fromEntries(['PATH', 'Path', 'SystemRoot', 'windir', 'COMSPEC', 'PATHEXT', 'LANG'].filter((k) => process.env[k] !== undefined).map((k) => [k, process.env[k]]));
    helper = await startHelper({ node: existsSync(pinned) ? pinned : process.execPath, roots: [root], env });
  });
  after(() => helper.stop());
  const run = (code, body, { extra = {}, timeoutMs = 20_000 } = {}) =>
    helper.run({
      root,
      content: root,
      harness: 'harness/index.mjs',
      timeoutMs,
      memoryMb: 256,
      setupTimeoutMs: 60_000,
      step: { id: 's', key: 's', title: 's', check: { type: 'script' }, starter: '', solution: '', checks: `export default async function check(ctx, t) {\n${body}\n}`, extra },
      code,
    });
  const red = (r) => r.checks.filter((c) => !c.ok).map((c) => `${c.label}: ${c.message}`);

  it('names the line of a syntax error in the second file, and hides the folder', async () => {
    const r = await run(`// ==== file: a.proto ====\n${proto(ORDERS)}\n// ==== file: server.js ====\nexport const x = 1;\nexport const = 2;\n`, 'await ctx.load(["x"]);');
    assert.match(red(r)[0], /^Your code loads: Your code has a syntax error on line 14: Unexpected token/);
  });
  it('names the line of a mistake in the .proto file', async () => {
    const r = await run('// ==== file: main.js ====\nexport const x = 1;\n// ==== file: a.proto ====\nsyntax = "proto3";\nmessage A {\n  string id = 1;\n  sting name = 2;\n}\n', 'await ctx.protos();');
    assert.deepEqual(red(r), ['Your .proto compiles: a.proto, line 7: "sting" is not defined. Did you mean string?']);
  });
  it('says which export or service is missing', async () => {
    const r = await run('export const y = 1;', 'await ctx.load(["x"]);');
    assert.match(red(r)[0], /^`x` is exported/);
    const s = await run(`// ==== file: a.proto ====\n${proto('message A {}')}`, 'await ctx.rpc({ "a.v1.Orders": {} });');
    assert.match(red(s)[0], /^The service a\.v1\.Orders is there/);
  });
  it('lets files import each other and load the .proto beside them by its name', async () => {
    const r = await run(
      `// ==== file: a.proto ====\n${proto(ORDERS)}\n// ==== file: b.js ====\nimport { n } from './c.js';\nimport loader from '@grpc/proto-loader';\nexport const keys = Object.keys(loader.loadSync('a.proto'));\nexport const m = n;\n// ==== file: c.js ====\nexport const n = 5;\n`,
      'const mod = await ctx.load(["keys", "m"]); t.ok(mod.keys.includes("a.v1.Orders") && mod.m === 5, "works", ctx.show(mod.keys));',
    );
    assert.deepEqual(red(r), []);
  });
  it('turns an error in a listener and a rejected promise into a red line with the learner’s line', async () => {
    const r = await run('export function go() {\n  setTimeout(() => {\n    null.x;\n  }, 10);\n}', 'const m = await ctx.load(["go"]); m.go(); await ctx.advance(100); t.pass("went on");');
    assert.match(red(r)[0], /^Nothing crashes: Your code crashed.*your code, line 3/);
    const s = await run('export async function go() {\n  throw new Error("oops");\n}', 'const m = await ctx.load(["go"]); m.go(); await ctx.advance(100);');
    assert.match(red(s)[0], /nothing caught it: oops \(your code, line 2\)/);
  });
  it('shows what went over the wire, and the learner’s console', async () => {
    const r = await run('export const handler = (req, res) => { console.log("asked", req.url); res.end("yes"); };', 'const m = await ctx.load(["handler"]); const w = await ctx.serve(m.handler); const a = await ctx.request(w.url + "/x"); t.equal(a.text(), "yes", "answers");');
    assert.deepEqual(red(r), []);
    assert.match(r.output[0].lines.join('\n'), /GET \/x ← 200 yes/);
    assert.deepEqual(r.output[1].lines, ['Your console:', 'asked /x']);
  });
  it('refuses a connection to any other computer', async () => {
    const r = await run('import grpc from "@grpc/grpc-js";\nexport const get = () => fetch("http://192.0.2.1/").catch((e) => e.cause.message);', 'const m = await ctx.load(["get"]); t.equal((await ctx.until(m.get())).value, "", "x");');
    assert.match(red(r)[0], /never leaves your computer: a connection to 192\.0\.2\.1 was refused/);
  });
  it('stops an endless loop, and works again after it', async () => {
    const r = await run('export function go() { for (;;); }', 'const m = await ctx.load(["go"]); m.go();', { timeoutMs: 1500 });
    assert.equal(r.stopped, true);
    assert.equal((await run('export const x = 1;', 't.pass("ok");')).passed, true);
  });
});
