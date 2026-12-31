// The part of Azure in front of the services: Microsoft Entra ID, managed
// identity, role assignments (RBAC) and Key Vault, as a small model on
// 127.0.0.1. The learner's side is the real SDK: `DefaultAzureCredential` asks
// the managed identity endpoint for a token, the storage and Key Vault clients
// send it over HTTPS, and the front door here answers 401, 403 or lets the
// request through to Azurite.
//
//   const cloud = await createCloud(storage);
//   const app = cloud.identity('app');                       // { principalId, clientId }
//   cloud.assign(app, 'Storage Blob Data Reader', cloud.scope.container('uploads'));
//   cloud.runAs(app);                                        // process.env, as App Service sets it
//   new BlobServiceClient(cloud.url.blob, new DefaultAzureCredential());
//
// Simplified: role assignments work at once (Azure needs up to ten minutes);
// only the roles in ROLES exist; tokens are never expired; storage's
// firewall and the vault's own network rules are not here.
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';

import { selfSigned } from './certificate.mjs';

export const TENANT = '72f0a1c4-5d1e-4c0b-9a53-0d6f1b0a0001';
export const SUBSCRIPTION = '1b2c3d4e-0000-4000-8000-00000000aaaa';
export const GROUP = 'rg-files-dev';

const BLOB = 'Microsoft.Storage/storageAccounts/blobServices';
const QUEUE = 'Microsoft.Storage/storageAccounts/queueServices/queues';
const TABLE = 'Microsoft.Storage/storageAccounts/tableServices/tables';
const VAULT = 'Microsoft.KeyVault/vaults/secrets';

/**
 * The built-in roles the lessons use, with the operations they allow on data.
 * Owner, Contributor and Reader manage resources and allow nothing here: that
 * is the surprise the identity lesson is about.
 */
export const ROLES = {
  Owner: [],
  Contributor: [],
  Reader: [],
  'Storage Blob Data Reader': [`${BLOB}/containers/read`, `${BLOB}/containers/blobs/read`, `${BLOB}/generateUserDelegationKey/action`],
  'Storage Blob Data Contributor': [
    `${BLOB}/containers/read`,
    `${BLOB}/containers/write`,
    `${BLOB}/containers/delete`,
    `${BLOB}/containers/blobs/read`,
    `${BLOB}/containers/blobs/write`,
    `${BLOB}/containers/blobs/add/action`,
    `${BLOB}/containers/blobs/delete`,
    `${BLOB}/containers/blobs/move/action`,
    `${BLOB}/generateUserDelegationKey/action`,
  ],
  'Storage Blob Data Owner': [`${BLOB}/containers/*`, `${BLOB}/generateUserDelegationKey/action`],
  'Storage Blob Delegator': [`${BLOB}/generateUserDelegationKey/action`],
  'Storage Queue Data Reader': [`${QUEUE}/read`, `${QUEUE}/messages/read`],
  'Storage Queue Data Contributor': [`${QUEUE}/read`, `${QUEUE}/write`, `${QUEUE}/delete`, `${QUEUE}/messages/*`],
  'Storage Queue Data Message Sender': [`${QUEUE}/messages/add/action`],
  'Storage Queue Data Message Processor': [`${QUEUE}/messages/read`, `${QUEUE}/messages/process/action`],
  'Storage Table Data Reader': [`${TABLE}/read`, `${TABLE}/entities/read`],
  'Storage Table Data Contributor': [`${TABLE}/read`, `${TABLE}/write`, `${TABLE}/delete`, `${TABLE}/entities/*`],
  'Key Vault Reader': [`${VAULT}/readMetadata/action`],
  'Key Vault Secrets User': [`${VAULT}/getSecret/action`, `${VAULT}/readMetadata/action`],
  'Key Vault Secrets Officer': [`${VAULT}/*`],
  'Key Vault Administrator': [`${VAULT}/*`],
};

/** The built-in roles' ids, the same in every subscription (checked against Microsoft's list on 2026-12-31). */
export const ROLE_IDS = {
  Owner: '8e3af657-a8ff-443c-a75c-2fe8c4bcb635',
  Contributor: 'b24988ac-6180-42a0-ab88-20f7382dd24c',
  Reader: 'acdd72a7-3385-48ef-bd42-f606fba81ae7',
  'Storage Blob Data Reader': '2a2b9908-6ea1-4ae2-8e65-a410df84e7d1',
  'Storage Blob Data Contributor': 'ba92f5b4-2d11-453d-a403-e96b0029c9fe',
  'Storage Blob Data Owner': 'b7e6dc6d-f1e8-4753-8033-0f276bb0955b',
  'Storage Blob Delegator': 'db58b8e5-c6ad-4a2a-8342-4190687cbf4a',
  'Storage Queue Data Reader': '19e7f393-937e-4f77-808e-94535e297925',
  'Storage Queue Data Contributor': '974c5e8b-45b9-4653-ba55-5f855dd0fb88',
  'Storage Queue Data Message Sender': 'c6a89b2d-59bc-44d0-9896-0f6e12d7b80a',
  'Storage Queue Data Message Processor': '8a0f0c08-91a1-4084-bc3d-661d67233fed',
  'Storage Table Data Reader': '76199698-9eea-4c19-bc75-cec21354c6b6',
  'Storage Table Data Contributor': '0a9a7e1f-b9d0-4cc4-a60d-0319b160aaa3',
  'Key Vault Reader': '21090545-7ca7-4776-b22c-e363652d74d2',
  'Key Vault Secrets User': '4633458b-17de-408a-b874-0445c86b69e6',
  'Key Vault Secrets Officer': 'b86a8fe4-44ce-4948-aee5-eccb2c155cd7',
  'Key Vault Administrator': '00482a5a-887f-4fb3-b363-3b7fe8e74483',
};
/** What a storage role assignment can let an identity do, by a short name. */
export const DATA_ACTIONS = {
  readBlob: `${BLOB}/containers/blobs/read`,
  writeBlob: `${BLOB}/containers/blobs/write`,
  deleteBlob: `${BLOB}/containers/blobs/delete`,
  ownBlob: `${BLOB}/containers/blobs/manageOwnership/action`,
  addMessage: `${QUEUE}/messages/add/action`,
  takeMessage: `${QUEUE}/messages/process/action`,
  readRow: `${TABLE}/entities/read`,
  writeRow: `${TABLE}/entities/write`,
};
/** True when the role (by name or id) allows the action. */
export const roleAllows = (role, action) => {
  const name = ROLES[role] ? role : Object.keys(ROLE_IDS).find((n) => ROLE_IDS[n] === String(role).toLowerCase());
  return (ROLES[name] ?? []).some((p) => allowsAction(p, action));
};

const allowsAction = (pattern, action) =>
  pattern.endsWith('/*') ? action.startsWith(pattern.slice(0, -1)) : pattern === action;
/** A scope covers itself and everything below it. Resource ids don't care about case. */
const covers = (scope, id) => {
  const [s, i] = [scope, id].map((x) => x.toLowerCase().replace(/\/+$/, ''));
  return i === s || i.startsWith(`${s}/`);
};

/** What a storage request does, and to which resource: `{ action, resource }`. */
export function storageOperation(service, method, url) {
  const [, account, ...rest] = decodeURIComponent(url.pathname).split('/');
  const q = url.searchParams;
  const base = `/subscriptions/${SUBSCRIPTION}/resourceGroups/${GROUP}/providers/Microsoft.Storage/storageAccounts/${account}`;
  const read = method === 'GET' || method === 'HEAD';
  const crud = read ? 'read' : method === 'DELETE' ? 'delete' : 'write';
  if (service === 'blob') {
    const home = `${base}/blobServices/default`;
    if (q.get('comp') === 'userdelegationkey') return { action: `${BLOB}/generateUserDelegationKey/action`, resource: home };
    const [container, ...blob] = rest;
    if (!container) return { action: `${BLOB}/containers/read`, resource: home };
    const resource = `${home}/containers/${container}`;
    if (q.get('restype') === 'container' && q.get('comp') !== 'list') return { action: `${BLOB}/containers/${crud}`, resource };
    return { action: `${BLOB}/containers/blobs/${crud}`, resource: blob.length ? `${resource}/blobs/${blob.join('/')}` : resource };
  }
  if (service === 'queue') {
    const [queue, messages, id] = rest;
    const home = `${base}/queueServices/default`;
    if (!queue) return { action: `${QUEUE}/read`, resource: home };
    const resource = `${home}/queues/${queue}`;
    if (messages !== 'messages') return { action: `${QUEUE}/${crud}`, resource };
    if (method === 'POST') return { action: `${QUEUE}/messages/add/action`, resource };
    if (id) return { action: method === 'DELETE' ? `${QUEUE}/messages/process/action` : `${QUEUE}/messages/write`, resource };
    if (method === 'DELETE') return { action: `${QUEUE}/messages/delete`, resource };
    return { action: q.get('peekonly') === 'true' ? `${QUEUE}/messages/read` : `${QUEUE}/messages/process/action`, resource };
  }
  const home = `${base}/tableServices/default`;
  const table = /^([A-Za-z][A-Za-z0-9]*)/.exec(rest[0] ?? '')?.[1];
  if (!table || table === 'Tables') return { action: `${TABLE}/${method === 'POST' ? 'write' : crud}`, resource: home };
  return {
    action: `${TABLE}/entities/${method === 'POST' ? 'add/action' : crud}`,
    resource: `${home}/tables/${table}`,
  };
}

const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
const xml = (code, message) => `<?xml version="1.0" encoding="utf-8"?><Error><Code>${code}</Code><Message>${message}</Message></Error>`;
const readBody = async (req) => {
  const parts = [];
  for await (const c of req) parts.push(c);
  return Buffer.concat(parts).toString('utf8');
};
const listen = (server) =>
  new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', () => resolve(server.address().port)));

/**
 * `storage`: `{ account, endpoints: { blob, queue, table }, delegationSeed, sas }`,
 * where `sas` is an account SAS the front door uses to pass a request on.
 */
export async function createCloud(storage) {
  const identities = new Map();
  const tokens = new Map();
  const assignments = [];
  const requests = [];
  const tokenCalls = [];
  const secrets = new Map();
  const header = randomBytes(16).toString('hex');
  let current = null;
  const open = [];

  const resourceGroup = `/subscriptions/${SUBSCRIPTION}/resourceGroups/${GROUP}`;
  const accountId = `${resourceGroup}/providers/Microsoft.Storage/storageAccounts/${storage.account}`;
  const vaultId = `${resourceGroup}/providers/Microsoft.KeyVault/vaults/kv-files-dev`;
  const scope = {
    subscription: `/subscriptions/${SUBSCRIPTION}`,
    group: resourceGroup,
    account: accountId,
    container: (name) => `${accountId}/blobServices/default/containers/${name}`,
    queue: (name) => `${accountId}/queueServices/default/queues/${name}`,
    table: (name) => `${accountId}/tableServices/default/tables/${name}`,
    vault: vaultId,
  };

  const isAllowed = (principalId, action, resource) =>
    assignments.some(
      (a) => a.principalId === principalId && covers(a.scope, resource) && (ROLES[a.role] ?? []).some((p) => allowsAction(p, action)),
    );
  /** The caller behind a bearer token for this audience, or null. */
  const caller = (req, audience) => {
    const token = tokens.get(/^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1]);
    return token && token.audience.startsWith(audience) ? token.principalId : null;
  };
  const note = (entry) => {
    requests.push(entry);
    return entry;
  };

  // ---- The managed identity endpoint, as App Service and Functions offer it.
  const identityServer = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const answer = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const clientId = url.searchParams.get('client_id');
    const resource = url.searchParams.get('resource') ?? '';
    tokenCalls.push({ clientId, resource });
    if (req.headers['x-identity-header'] !== header) return answer(401, { statusCode: 401, message: 'Unauthorized' });
    const id = clientId ? [...identities.values()].find((i) => i.clientId === clientId && current?.includes(i)) : current?.find((i) => i.system);
    if (!id)
      return answer(400, {
        statusCode: 400,
        message: clientId
          ? `Unable to load the proper Managed Identity: no identity with client id ${clientId} is assigned to this app.`
          : 'Unable to load the proper Managed Identity: this app has no system-assigned identity. Say which user-assigned identity you mean (its client id).',
      });
    const now = Math.floor(Date.now() / 1000);
    const claims = { aud: resource, iss: `https://sts.windows.net/${TENANT}/`, iat: now, nbf: now - 60, exp: now + 86_400, appid: id.clientId, oid: id.principalId, sub: id.principalId, tid: TENANT };
    const unsigned = `${b64({ typ: 'JWT', alg: 'HS256' })}.${b64(claims)}`;
    const token = `${unsigned}.${createHmac('sha256', header).update(unsigned).digest('base64url')}`;
    tokens.set(token, { principalId: id.principalId, audience: resource });
    answer(200, { access_token: token, expires_on: String(claims.exp), resource, token_type: 'Bearer', client_id: id.clientId });
  });

  // ---- The storage front door.
  const storageHandler = (service) => async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    let op = storageOperation(service, req.method, url);
    // A table transaction names its table only inside: look there.
    const batch = service === 'table' && url.pathname.endsWith('/$batch') ? await readBody(req) : null;
    const inside = batch && /^(?:POST|PUT|PATCH|MERGE|DELETE) \S*?\/([A-Za-z][A-Za-z0-9]*)(?:\(|\?| )/m.exec(batch)?.[1];
    if (inside) op = { action: `${TABLE}/entities/write`, resource: `${accountId}/tableServices/default/tables/${inside}` };
    const entry = note({ service, method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), ...op, status: 0 });
    const refuse = (status, code, message) => {
      entry.status = status;
      entry.code = code;
      const table = service === 'table';
      const body = table ? JSON.stringify({ 'odata.error': { code, message: { lang: 'en-US', value: message } } }) : xml(code, message);
      req.resume();
      res.writeHead(status, {
        'content-type': table ? 'application/json;odata=minimalmetadata' : 'application/xml',
        'x-ms-error-code': code,
        ...(status === 401 ? { 'www-authenticate': `Bearer authorization_uri=https://login.microsoftonline.com/${TENANT}/oauth2/authorize resource_id=https://storage.azure.com` } : {}),
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    const headers = { ...req.headers };
    const delegate = url.searchParams.get('skoid');
    entry.sas = url.searchParams.has('sig');
    if (entry.sas) {
      // A user delegation SAS can do no more than the identity that signed it.
      if (delegate && !isAllowed(delegate, op.action, op.resource))
        return refuse(403, 'AuthorizationPermissionMismatch', 'This request is not authorized to perform this operation using this permission.');
    } else if (/^SharedKey/.test(req.headers.authorization ?? '')) {
      return refuse(403, 'KeyBasedAuthenticationNotPermitted', 'Key based authentication is not permitted on this storage account.');
    } else {
      const principalId = caller(req, 'https://storage.azure.com');
      if (!principalId) return refuse(401, 'NoAuthenticationInformation', 'Server failed to authenticate the request. Please refer to the information in the www-authenticate header.');
      entry.principalId = principalId;
      if (!isAllowed(principalId, op.action, op.resource))
        return refuse(403, 'AuthorizationPermissionMismatch', 'This request is not authorized to perform this operation using this permission.');
      if (url.searchParams.get('comp') === 'userdelegationkey') {
        const body = await readBody(req);
        const [start, expiry] = ['Start', 'Expiry'].map((n) => new RegExp(`<${n}>([^<]+)</${n}>`).exec(body)?.[1] ?? '');
        const version = String(req.headers['x-ms-version']);
        const value = createHmac('sha256', storage.delegationSeed).update([principalId, TENANT, start, expiry, 'b', version].join('\n'), 'utf8').digest('base64');
        entry.status = 200;
        res.writeHead(200, { 'content-type': 'application/xml' });
        return res.end(
          `<?xml version="1.0" encoding="utf-8"?><UserDelegationKey><SignedOid>${principalId}</SignedOid><SignedTid>${TENANT}</SignedTid><SignedStart>${start}</SignedStart><SignedExpiry>${expiry}</SignedExpiry><SignedService>b</SignedService><SignedVersion>${version}</SignedVersion><Value>${value}</Value></UserDelegationKey>`,
        );
      }
      delete headers.authorization;
      for (const [k, v] of new URLSearchParams(storage.sas)) url.searchParams.set(k, v);
    }
    delete headers.host;
    headers['x-lab-onward'] = '1'; // The harness's request log leaves these out: the learner's request is the one before.
    const target = new URL(storage.endpoints[service]);
    const onward = http.request(
      { host: target.hostname, port: target.port, method: req.method, path: url.pathname + (entry.sas ? new URL(req.url, 'http://x').search : `?${url.searchParams}`), headers },
      (from) => {
        entry.status = from.statusCode;
        res.writeHead(from.statusCode, from.headers);
        from.pipe(res);
      },
    );
    onward.on('error', () => res.destroy());
    if (batch === null) req.pipe(onward);
    else onward.end(batch);
  };

  // ---- Key Vault: secrets only.
  const vaultHandler = async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const [, kind, name, version] = url.pathname.split('/');
    const action = req.method === 'PUT' ? 'setSecret/action' : req.method === 'DELETE' ? 'delete' : name && version !== 'versions' ? 'getSecret/action' : 'readMetadata/action';
    const entry = note({ service: 'vault', method: req.method, path: url.pathname, action: `${VAULT}/${action}`, resource: `${vaultId}/secrets/${name ?? ''}`, status: 0 });
    const answer = (status, body, headers = {}) => {
      entry.status = status;
      res.writeHead(status, { 'content-type': 'application/json', ...headers });
      res.end(JSON.stringify(body));
    };
    const refuse = (status, code, message, headers) => answer(status, { error: { code, message } }, headers);
    const principalId = caller(req, 'https://vault.azure.net');
    if (!principalId) {
      req.resume();
      return refuse(401, 'Unauthorized', 'AKV10000: Request is missing a Bearer or PoP token.', {
        'www-authenticate': `Bearer authorization="https://login.microsoftonline.com/${TENANT}", resource="https://vault.azure.net"`,
      });
    }
    entry.principalId = principalId;
    const body = await readBody(req);
    if (!isAllowed(principalId, entry.action, entry.resource))
      return refuse(403, 'Forbidden', `Caller is not authorized to perform action on resource. Action: '${VAULT}/${action}'`);
    if (kind !== 'secrets') return refuse(404, 'NotFound', 'Only secrets are here.');
    const bundle = (s, withValue) => ({
      ...(withValue ? { value: s.value } : {}),
      id: `${api.url.vault}/secrets/${s.name}/${s.version}`,
      attributes: { enabled: s.enabled, created: s.created, updated: s.created, recoveryLevel: 'Recoverable+Purgeable', recoverableDays: 90 },
      tags: {},
    });
    if (req.method === 'PUT') return answer(200, bundle(cloudSetSecret(name, JSON.parse(body).value), true));
    if (!name) return answer(200, { value: [...secrets.values()].map((v) => bundle(v.at(-1), false)), nextLink: null });
    const versions = secrets.get(name);
    if (!versions) return refuse(404, 'SecretNotFound', `A secret with (name/id) ${name} was not found in this key vault.`);
    if (version === 'versions') return answer(200, { value: versions.map((v) => bundle(v, false)), nextLink: null });
    const s = version ? versions.find((v) => v.version === version) : versions.at(-1);
    if (!s) return refuse(404, 'SecretNotFound', `A secret with (name/id) ${name}/${version} was not found in this key vault.`);
    if (!s.enabled) return refuse(403, 'Forbidden', 'Operation get is not allowed on a disabled secret.');
    return answer(200, bundle(s, true));
  };
  function cloudSetSecret(name, value) {
    const s = { name, value, version: randomUUID().replaceAll('-', ''), enabled: true, created: Math.floor(Date.now() / 1000) };
    secrets.set(name, [...(secrets.get(name) ?? []), s]);
    return s;
  }

  const { key, cert } = selfSigned();
  tls.setDefaultCACertificates([...tls.getCACertificates('default'), cert]);
  const serve = async (handler) => {
    const server = https.createServer({ key, cert }, (req, res) => {
      Promise.resolve(handler(req, res)).catch(() => res.destroy());
    });
    open.push(server);
    return `https://127.0.0.1:${await listen(server)}`;
  };
  open.push(identityServer);
  const identityUrl = `http://127.0.0.1:${await listen(identityServer)}/msi/token`;
  const [blob, queue, table, vault] = await Promise.all([
    serve(storageHandler('blob')),
    serve(storageHandler('queue')),
    serve(storageHandler('table')),
    serve(vaultHandler),
  ]);

  const api = {
    url: { blob: `${blob}/${storage.account}`, queue: `${queue}/${storage.account}`, table: `${table}/${storage.account}`, vault },
    scope,
    requests,
    tokenCalls,
    /** A managed identity: system-assigned, or user-assigned when `user` is true. */
    identity(name, { user = false } = {}) {
      if (!identities.has(name)) identities.set(name, { name, system: !user, principalId: randomUUID(), clientId: randomUUID() });
      return identities.get(name);
    },
    assign(identity, role, at) {
      if (!ROLES[role]) throw new Error(`No built-in role "${role}" in this lab.`);
      assignments.push({ principalId: identity.principalId, role, scope: at });
    },
    /** Would this identity be let through? `what` is a name in DATA_ACTIONS. */
    allows: (identity, what, at) => isAllowed(identity.principalId, DATA_ACTIONS[what], at),
    roles: Object.keys(ROLES),
    unassignAll: () => assignments.splice(0),
    /** Sets the variables App Service gives an app that has these identities. */
    runAs(...ids) {
      current = ids;
      process.env.IDENTITY_ENDPOINT = identityUrl;
      process.env.IDENTITY_HEADER = header;
    },
    setSecret: (name, value) => cloudSetSecret(name, value).version,
    disableSecret(name, version) {
      const s = secrets.get(name)?.find((v) => v.version === version);
      if (s) s.enabled = false;
    },
    async close() {
      for (const s of open) {
        s.closeAllConnections();
        s.close();
      }
    },
  };
  return api;
}
