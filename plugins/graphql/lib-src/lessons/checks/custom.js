// Lessons with their own Run/Check logic: HTTP status codes and depth limits.
import { GraphQLError, parse, Kind } from 'graphql';
import { createSchema } from 'graphql-yoga';
import { BLOG_SDL, blogResolvers } from '../../lib/blog.js';
import { createDb } from '../../lib/db.js';
import { makeYoga, httpRun } from '../../lib/exec.js';
import { loadCode, makeConsole } from '../../lib/learner.js';
import { createTester, expect, Fail, errorList } from '../../lib/tester.js';

const learnerError = (e) => [{ type: 'text', tone: 'error', text: e.isLearner ? e.message : `Error: ${e.message}` }];

// ------------------------------------------------------------------ HTTP status codes
function createStatusServer() {
  const db = createDb();
  const schema = createSchema({ typeDefs: BLOG_SDL, resolvers: blogResolvers });
  // Step 0: an auth check that runs BEFORE GraphQL (like an Express middleware).
  const authPlugin = {
    onRequest({ request, endResponse, fetchAPI }) {
      const header = request.headers.get('authorization');
      if (!header) return;
      const token = header.replace(/^Bearer\s+/i, '');
      if (!db.raw.sessions.some((s) => s.token === token)) {
        endResponse(new fetchAPI.Response(
          JSON.stringify({ errors: [{ message: 'Invalid or expired token', extensions: { code: 'UNAUTHENTICATED' } }] }),
          { status: 401, headers: { 'content-type': 'application/json' } },
        ));
      }
    },
  };
  const yoga = makeYoga({
    schema,
    plugins: [authPlugin],
    context: ({ request }) => {
      if (request.headers.get('x-simulate-crash')) throw new Error('Database connection pool exhausted');
      return { db };
    },
  });
  return { yoga, db };
}

const STATUS_KEYS = ['ok', 'fieldError', 'syntaxError', 'validationError', 'unauthenticated', 'serverCrash'];

function loadRequests(code, logs) {
  const { requests } = loadCode(code, { console: makeConsole(logs) }, ['requests']);
  if (!requests || typeof requests !== 'object') {
    const e = new Error('Your code must declare an object called `requests`.');
    e.isLearner = true;
    throw e;
  }
  return requests;
}

async function sendStatus(req, accept) {
  const { yoga, db } = createStatusServer();
  return httpRun(yoga, db, { query: req?.query ?? '', headers: req?.headers ?? {}, accept });
}

const httpStatus = {
  async run(code) {
    const logs = [];
    let requests;
    try { requests = loadRequests(code, logs); } catch (e) { return learnerError(e); }
    const blocks = [];
    for (const key of STATUS_KEYS) {
      const req = requests[key];
      if (!req) { blocks.push({ type: 'text', tone: 'error', text: `requests.${key} is missing.` }); continue; }
      const r = await sendStatus(req, 'application/graphql-response+json');
      const legacy = await sendStatus(req, 'application/json');
      blocks.push({
        type: 'request', title: key, status: r.status, body: r.body, trips: [], serverLog: [], query: req.query, headers: req.headers,
        note: `"data" key ${r.body && typeof r.body === 'object' && 'data' in r.body ? 'is present -> execution started' : 'is missing -> failed before execution'}. With the old "Accept: application/json" this server answers ${legacy.status}.`,
      });
    }
    if (logs.length) blocks.push({ type: 'logs', lines: logs });
    return blocks;
  },

  async check(code) {
    const t = createTester();
    let requests;
    try { requests = loadRequests(code, []); } catch (e) {
      t.fail('Your code declares `requests`', e.message);
      return t.results;
    }
    const send = async (key) => {
      if (!requests[key]?.query && requests[key]?.query !== '') throw new Fail(`requests.${key} needs a "query".`);
      return sendStatus(requests[key], 'application/graphql-response+json');
    };
    const hasData = (r) => r.body && typeof r.body === 'object' && 'data' in r.body;
    await t.test('ok -> 200, data, no errors', async () => {
      const r = await send('ok');
      expect.status(r, 200);
      expect.noErrors(r);
    });
    await t.test('fieldError -> 200 with data AND errors', async () => {
      const r = await send('fieldError');
      expect.status(r, 200, r.status === 400 ? 'A 400 means your query has a syntax or validation problem. It must be VALID, but a resolver must fail (e.g. user(id: "999")).' : '');
      expect.ok(errorList(r).length > 0, 'There are no errors. Ask for something that makes a resolver throw, like user(id: "999") { name }.');
      expect.ok(hasData(r), 'The "data" key should be present (execution started).');
    });
    await t.test('syntaxError -> 400, GRAPHQL_PARSE_FAILED, no data', async () => {
      const r = await send('syntaxError');
      expect.status(r, 400, 'Break the syntax, for example remove the last "}".');
      expect.error(r, { code: 'GRAPHQL_PARSE_FAILED' });
      expect.ok(!hasData(r), 'There should be no "data" key.');
    });
    await t.test('validationError -> 400, GRAPHQL_VALIDATION_FAILED', async () => {
      const r = await send('validationError');
      expect.status(r, 400, 'Use valid syntax, but ask for a field that does not exist, e.g. { users { nickname } }.');
      expect.error(r, { code: 'GRAPHQL_VALIDATION_FAILED' });
    });
    await t.test('unauthenticated -> 401 (rejected before GraphQL runs)', async () => {
      const r = await send('unauthenticated');
      expect.status(r, 401, "Add headers: { authorization: 'Bearer wrong-token' }.");
    });
    await t.test('serverCrash -> 500', async () => {
      const r = await send('serverCrash');
      expect.status(r, 500, "Add headers: { 'x-simulate-crash': 'yes' }.");
    });
    return t.results;
  },
};

// ------------------------------------------------------------------ depth limit
const MAX_DEPTH = 4;
const DEPTH_SAMPLES = [
  { query: '{ users { name } }', depth: 2 },
  { query: '{ posts { title author { name } } }', depth: 3 },
  { query: '{ post(id: "1") { ... on Post { title author { name } } } }', depth: 3 },
  { query: '{ users { posts { author { posts { title } } } } }', depth: 5 },
  { query: '{ posts { author { posts { author { posts { author { name } } } } } } }', depth: 7 },
];

function depthServer(depthOf) {
  const db = createDb();
  const schema = createSchema({ typeDefs: BLOG_SDL, resolvers: blogResolvers });
  const depthLimitRule = (context) => ({
    OperationDefinition(node) {
      const depth = depthOf(node.selectionSet);
      if (typeof depth === 'number' && depth > MAX_DEPTH) {
        context.reportError(new GraphQLError(`Query is too deep: depth ${depth}, max ${MAX_DEPTH}`, {
          nodes: [node],
          extensions: { code: 'DEPTH_LIMIT' },
        }));
      }
    },
  });
  const plugin = { onValidate({ addValidationRule }) { addValidationRule(depthLimitRule); } };
  return { yoga: makeYoga({ schema, plugins: [plugin], context: () => ({ db }) }), db };
}

function loadDepthOf(code, logs) {
  const { depthOf } = loadCode(code, { console: makeConsole(logs) }, ['depthOf']);
  if (typeof depthOf !== 'function') {
    const e = new Error('Your code must declare a function called depthOf(selectionSet).');
    e.isLearner = true;
    throw e;
  }
  return depthOf;
}

const opSelection = (query) => parse(query).definitions.find((d) => d.kind === Kind.OPERATION_DEFINITION).selectionSet;

const depthLimits = {
  async run(code) {
    const logs = [];
    let depthOf;
    try { depthOf = loadDepthOf(code, logs); } catch (e) { return learnerError(e); }
    const blocks = [];
    for (const s of DEPTH_SAMPLES) {
      let mine;
      try { mine = depthOf(opSelection(s.query)); } catch (e) { mine = `error: ${e.message}`; }
      const { yoga, db } = depthServer(depthOf);
      const r = await httpRun(yoga, db, { query: s.query });
      blocks.push({
        type: 'request', title: `depthOf = ${JSON.stringify(mine)} (correct: ${s.depth})`, status: r.status, body: r.body, trips: r.trips, serverLog: [], query: s.query,
        note: s.depth > MAX_DEPTH ? `Deeper than ${MAX_DEPTH}: should be rejected with DEPTH_LIMIT before any resolver runs (0 DB calls).` : `Depth ${s.depth} <= ${MAX_DEPTH}: allowed.`,
      });
    }
    if (logs.length) blocks.push({ type: 'logs', lines: logs });
    return blocks;
  },

  async check(code) {
    const t = createTester();
    let depthOf;
    try { depthOf = loadDepthOf(code, []); } catch (e) {
      t.fail('Your code declares depthOf', e.message);
      return t.results;
    }
    for (const s of DEPTH_SAMPLES.slice(0, 4)) {
      await t.test(`depthOf(${s.query}) is ${s.depth}`, () => {
        const got = depthOf(opSelection(s.query));
        expect.ok(got === s.depth, `Expected ${s.depth}, but your function returned ${JSON.stringify(got)}.`);
      });
    }
    await t.test(`A query deeper than ${MAX_DEPTH} is rejected (400, DEPTH_LIMIT, 0 DB calls)`, async () => {
      const { yoga, db } = depthServer(depthOf);
      const r = await httpRun(yoga, db, { query: DEPTH_SAMPLES[4].query });
      expect.status(r, 400);
      expect.error(r, { code: 'DEPTH_LIMIT' });
      expect.ok(r.trips.length === 0, 'No resolver should run for a rejected query.');
    });
    await t.test('A normal query (depth 3) is still allowed', async () => {
      const { yoga, db } = depthServer(depthOf);
      const r = await httpRun(yoga, db, { query: DEPTH_SAMPLES[1].query });
      expect.status(r, 200);
      expect.noErrors(r);
    });
    return t.results;
  },
};

export const customSpecs = {
  'http-status-codes': httpStatus,
  'depth-limits': depthLimits,
};
