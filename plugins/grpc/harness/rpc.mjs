// gRPC for the checks: the learner's .proto loaded, a server started, a client
// that remembers what came and when. All of it is the real @grpc/grpc-js.
import grpc from '@grpc/grpc-js';
import { fromJSON } from '@grpc/proto-loader';
import protobuf from 'protobufjs';

/** How every .proto of the lab is loaded; lesson "First service" shows it. */
export const LOADER = { longs: String, enums: String, defaults: true, oneofs: true };

/** A protobufjs root as grpc-js wants it: `pkg.shop.v1.Orders`. */
export const packageOf = (root, options = LOADER) => grpc.loadPackageDefinition(fromJSON(root.toJSON({ keepComments: false }), options));

/** Looks a dotted name up in a loaded package: `shop.v1.Orders`. */
export const find = (pkg, name) => name.split('.').reduce((o, k) => o?.[k], pkg);

export const codeName = (code) => grpc.status[code] ?? String(code);

/** Binds a grpc.Server to a free port of 127.0.0.1. */
export const bind = (server, port = 0) =>
  new Promise((resolve, reject) =>
    server.bindAsync(`127.0.0.1:${port}`, grpc.ServerCredentials.createInsecure(), (e, p) => (e ? reject(e) : resolve(p))),
  );

export function metadata(entries = {}) {
  const md = new grpc.Metadata();
  for (const [k, v] of Object.entries(entries)) for (const one of Array.isArray(v) ? v : [v]) md.add(k, one);
  return md;
}
const plain = (md) => Object.fromEntries(Object.entries(md?.getMap() ?? {}));
const errorOf = (e) => ({ code: codeName(e.code), details: e.details, metadata: plain(e.metadata) });

/**
 * A client for a service on `port`:
 *   call(method, request, { metadata, deadlineMs }) → { value } or { error: { code: 'NOT_FOUND', details, metadata } }, with `at`
 *   open(method, request or nothing, options) → { messages: [{ at, data }], status, ended, write, end, cancel, pause, resume }
 */
export function createClient(clock, Service, port, { options = {}, trace = () => {} } = {}) {
  const target = typeof port === 'number' ? `127.0.0.1:${port}` : port;
  const client = new Service(target, grpc.credentials.createInsecure(), options);
  const settings = ({ deadlineMs, ...more } = {}) => ({ ...(deadlineMs === undefined ? {} : { deadline: new Date(clock.now() + deadlineMs) }), ...more });
  const short = (v) => {
    const s = JSON.stringify(v) ?? '';
    return s.length > 160 ? `${s.slice(0, 157)}…` : s;
  };
  const isStream = (method) => Object.values(Service.service).find((m) => m.originalName === method || m.path.endsWith(`/${method}`));
  return {
    client,
    call(method, request, { metadata: md, ...opts } = {}) {
      const start = clock.now();
      trace(`${method} → ${short(request)}`);
      return new Promise((resolve) => {
        const call = client[method](request, metadata(md), settings(opts), (e, value) => {
          const at = clock.now() - start;
          trace(`${method} ← ${e ? `${codeName(e.code)}: ${e.details}` : short(value)}`);
          resolve(e ? { error: errorOf(e), at } : { value, at, trailers: trailers });
        });
        let trailers = {};
        call.on('status', (s) => (trailers = plain(s.metadata)));
      });
    },
    open(method, request, { metadata: md, ...opts } = {}) {
      const start = clock.now();
      const spec = isStream(method);
      const view = { messages: [], status: null, data: () => view.messages.map((m) => m.data) };
      trace(`${method} → ${request === undefined ? '(stream opened)' : short(request)}`);
      const args = [metadata(md), settings(opts)];
      let answer;
      const call = spec.requestStream
        ? spec.responseStream
          ? client[method](...args)
          : client[method](...args, (e, value) => (answer = e ? undefined : value))
        : client[method](request, ...args);
      view.call = call;
      if (spec.responseStream)
        call.on('data', (data) => {
          view.messages.push({ at: clock.now() - start, data });
          if (view.messages.length <= 12) trace(`${method} ← ${short(data)}`);
        });
      call.on('error', () => {});
      view.ended = new Promise((resolve) =>
        call.on('status', (s) => {
          // The callback of a client stream comes with the status; give it its turn.
          queueMicrotask(() => {
            view.status = { ...errorOf(s), at: clock.now() - start };
            view.value = answer;
            trace(`${method}: ended with ${view.status.code}${s.details && s.code ? `: ${s.details}` : ''}`);
            resolve(view);
          });
        }),
      );
      Object.assign(view, {
        write: (m) => call.write(m),
        end: () => call.end(),
        cancel: () => call.cancel(),
        pause: () => call.pause(),
        resume: () => call.resume(),
      });
      return view;
    },
    close: () => client.close(),
  };
}

export { grpc, protobuf };
