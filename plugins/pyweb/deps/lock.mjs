#!/usr/bin/env node
// Writes deps/lock.json: the pinned standalone CPython (python-build-standalone,
// the builds uv installs) and every wheel of the pack, each with its url and
// sha256 for every OS and CPU. Run it only to move to other versions, then bump
// runtime.deps in plugin.json and rebuild the pack:
//
//   node plugins/pyweb/deps/lock.mjs
//
// The versions are a closed set: pip resolved them once ("pip install --report"
// for the packages marked "direct"). Change them together.
/* eslint-disable no-console -- a command-line script */
import { writeFileSync } from 'node:fs';

const PYTHON = { version: '3.14.11', release: '20261215' };
const TARGETS = {
  'win32-x64': { triple: 'x86_64-pc-windows-msvc', wheel: /win_amd64/ },
  'linux-x64': { triple: 'x86_64-unknown-linux-gnu', wheel: /manylinux.*x86_64/ },
  'linux-arm64': { triple: 'aarch64-unknown-linux-gnu', wheel: /manylinux.*aarch64/ },
  'darwin-x64': { triple: 'x86_64-apple-darwin', wheel: /macosx.*(x86_64|universal2)/ },
  'darwin-arm64': { triple: 'aarch64-apple-darwin', wheel: /macosx.*(arm64|universal2)/ },
};
const WHEELS = {
  // direct
  fastapi: '0.170.9',
  pydantic: '2.14.4',
  'pydantic-settings': '2.16.4',
  sqlalchemy: '2.1.10',
  greenlet: '3.5.6',
  aiosqlite: '0.22.1',
  alembic: '1.20.1',
  pyjwt: '2.15.1',
  'python-multipart': '0.0.37',
  httpx2: '2.18.4',
  django: '6.1.4',
  djangorestframework: '3.18.3',
  flask: '3.1.3',
  pytest: '9.2.0',
  // what they need
  starlette: '1.11.2',
  'pydantic-core': '2.50.5',
  'annotated-types': '0.9.0',
  'annotated-doc': '0.0.7',
  'typing-extensions': '4.16.0',
  'typing-inspection': '0.4.5',
  'opentelemetry-api': '1.46.2',
  anyio: '4.17.0',
  idna: '3.22',
  httpcore2: '2.18.4',
  truststore: '0.10.5',
  h11: '0.16.0',
  'python-dotenv': '1.2.5',
  mako: '1.4.3',
  markupsafe: '3.0.4',
  asgiref: '3.14.0',
  sqlparse: '0.6.1',
  tzdata: '2026.6',
  werkzeug: '3.1.9',
  jinja2: '3.1.6',
  click: '8.5.1',
  itsdangerous: '2.2.0',
  blinker: '1.9.0',
  colorama: '0.4.6',
  pluggy: '1.7.0',
  iniconfig: '2.3.1',
  packaging: '26.4',
  pygments: '2.21.1',
};

const json = async (url) => {
  const res = await fetch(url, { headers: { 'user-agent': 'pack-lock' } });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
};

const release = await json(
  `https://api.github.com/repos/astral-sh/python-build-standalone/releases/tags/${PYTHON.release}`,
);
const python = {};
for (const [platform, { triple }] of Object.entries(TARGETS)) {
  const name = `cpython-${PYTHON.version}+${PYTHON.release}-${triple}-install_only_stripped.tar.gz`;
  const asset = release.assets.find((a) => a.name === name);
  if (!asset?.digest?.startsWith('sha256:')) throw new Error(`no digest for ${name}`);
  python[platform] = { url: asset.browser_download_url, sha256: asset.digest.slice(7) };
}

const wheels = [];
for (const [name, version] of Object.entries(WHEELS)) {
  const { urls } = await json(`https://pypi.org/pypi/${name}/${version}/json`);
  const files = urls.filter((u) => u.packagetype === 'bdist_wheel' && !u.yanked);
  const pure = files.find((u) => /-none-any\.whl$/.test(u.filename));
  const entry = (u) => ({ url: u.url, sha256: u.digests.sha256 });
  const native = {};
  for (const [platform, { wheel }] of Object.entries(TARGETS)) {
    const tag = files.find((u) => /-cp314-cp314-/.test(u.filename) && wheel.test(u.filename));
    if (tag) native[platform] = entry(tag);
  }
  if (Object.keys(native).length) wheels.push({ name, version, builds: native, ...(pure ? entry(pure) : {}) });
  else if (pure) wheels.push({ name, version, ...entry(pure) });
  else throw new Error(`no wheel for ${name} ${version}`);
  console.log(name, version, Object.keys(native).join(' ') || 'pure');
}
writeFileSync(
  new URL('./lock.json', import.meta.url),
  JSON.stringify({ python: { version: PYTHON.version, builds: python }, wheels }, null, 2) + '\n',
);
