// The real extension in a real Chromium, driven through the app's own server
// (crates/offerpath-core/examples/browser_bridge.rs), the way a Claude run
// uses it. Needs no Claude and touches no installed browser or profile.
//
//   cargo build -p offerpath-core --example browser_bridge
//   pnpm --filter @offerpath/chrome-extension test:e2e
/* global chrome -- used inside the extension's own worker (evaluate) */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const work = mkdtempSync(path.join(os.tmpdir(), 'offerpath-extension-'));
const resume = path.join(work, 'cv', 'Resume.pdf');

const PAGES = {
  '/apply': `<!doctype html><title>Apply | Acme</title><main style="padding:20px">
    <h1>Node.js Developer</h1>
    <label>Full name <input id="name" required></label><br>
    <label>Country <select id="country"><option value="">Pick</option><option value="in">India</option></select></label><br>
    <label><input type="checkbox" id="agree"> I agree</label><br>
    <label>Password <input type="password" id="pw"></label><br>
    <label for="cv">Attach resume</label><input type="file" id="cv" style="display:none"><br>
    <button id="late" type="button">Upload another file</button>
    <button id="ask" type="button">Ask me</button>
    <iframe title="reCAPTCHA" src="/recaptcha" style="width:300px;height:80px"></iframe>
    <div style="height:1500px"></div>
    <iframe id="ats" src="http://localhost:PORT/ats" style="width:600px;height:900px"></iframe>
    <a href="/done" target="_blank">Apply on company site</a>
    <p id="log"></p></main>
    <script>
      const log = (t) => (document.getElementById('log').textContent += t + ';');
      document.getElementById('name').addEventListener('input', (e) => log('name=' + e.target.value));
      document.getElementById('cv').addEventListener('change', (e) => log('cv=' + e.target.files[0].name + ':' + e.target.files[0].size));
      document.getElementById('late').onclick = () => {
        const input = Object.assign(document.createElement('input'), { type: 'file' });
        input.onchange = () => log('late=' + input.files[0].name);
        input.click();
      };
      document.getElementById('ask').onclick = () => log('confirm=' + confirm('Really submit?'));
    </script>`,
  '/ats': `<!doctype html><title>ATS</title><div style="height:700px">Form below</div>
    <label>Notice period <input id="notice"></label>
    <button id="send" onclick="document.title='sent';this.textContent='Sent '+document.getElementById('notice').value">Submit application</button>`,
  '/recaptcha': `<!doctype html><p>I'm not a robot</p>`,
  '/done': `<!doctype html><title>Done</title><p>Application received</p>`,
};

let steps = 0;
const ok = (what) => console.log(`ok ${++steps} ${what}`);

const server = http.createServer((req, res) => {
  const page = PAGES[req.url];
  res.writeHead(page ? 200 : 404, { 'content-type': 'text/html' });
  res.end((page ?? '').replaceAll('PORT', server.address().port));
});
let bridge;
let context;
try {
  await new Promise((resolve) => server.listen(0, resolve));
  const site = `http://127.0.0.1:${server.address().port}`;
  const { mkdirSync } = await import('node:fs');
  mkdirSync(path.dirname(resume));
  writeFileSync(resume, '%PDF-1.4 test');

  const exe = path.join(
    root,
    'target/debug/examples',
    `browser_bridge${process.platform === 'win32' ? '.exe' : ''}`,
  );
  const extension = path.join(work, 'extension');
  bridge = spawn(exe, [extension, path.dirname(resume), 'ada@gmail.com'], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const lines = [];
  const waitFor = async (find, what) => {
    const end = Date.now() + 40_000;
    while (Date.now() < end) {
      const hit = lines.find(find);
      if (hit) return hit;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`timed out waiting for ${what}`);
  };
  bridge.stdout.on('data', (d) => lines.push(...String(d).split(/\r?\n/).filter(Boolean)));
  const { url, headers } = JSON.parse(await waitFor((l) => l.startsWith('{'), 'the app'))
    .mcpServers['offerpath-chrome'];
  // The extension tries the app's first port first: with the real app open,
  // it would connect to that one and ask to be paired there.
  assert.equal(new URL(url).port, '47651', 'Close the Offerpath app first: it holds the port.');

  context = await chromium.launchPersistentContext(path.join(work, 'profile'), {
    channel: 'chromium',
    // Real window sizes, not Playwright's pretend one.
    viewport: null,
    headless: !process.argv.includes('--headed'),
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  await waitFor((l) => l === 'approved', 'the extension to connect');
  ok('the extension connects and is paired');

  // One profile is one request (Chrome starts the extension's connect twice).
  const worker = () => context.serviceWorkers()[0] ?? context.waitForEvent('serviceworker');
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(lines.filter((l) => l === 'approved').length, 1, 'asked to be paired once');
  const kept = await (
    await worker()
  ).evaluate(() => chrome.storage.local.get(['token', 'refused']));
  assert.ok(kept.token && !kept.refused, 'paired, and not marked as refused');
  ok('one profile asks to be paired once');

  let id = 0;
  const call = async (name, args = {}) => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: ++id,
        method: 'tools/call',
        params: { name, arguments: args },
      }),
    });
    const { result } = await response.json();
    return {
      failed: result.isError === true,
      text: result.content
        .filter((c) => c.type === 'text')
        .map((c) => c.text)
        .join('\n'),
      image: result.content.find((c) => c.type === 'image'),
    };
  };
  const good = async (name, args) => {
    const r = await call(name, args);
    assert.ok(!r.failed, `${name} failed: ${r.text}`);
    return r;
  };
  const refIn = (text, label) => {
    const line = text.split('\n').find((l) => l.includes(label));
    assert.ok(line, `no "${label}" in:\n${text}`);
    return /\[(ref_\w+)\]/.exec(line)[1];
  };
  const refOf = async (query, label) => refIn((await good('find', { tabId, query })).text, label);

  // An old "no" doesn't outlive a pairing: when Chrome stops the extension,
  // its alarm starts it again and it connects by itself. (Not tested with
  // chrome.runtime.reload(): this profile has Developer mode off, and Chrome
  // then turns an unpacked extension off on reload.)
  await (await worker()).evaluate(() => chrome.storage.local.set({ refused: true }));
  const devtools = await context.newCDPSession(context.pages()[0] ?? (await context.newPage()));
  await devtools.send('ServiceWorker.enable');
  await devtools.send('ServiceWorker.stopAllWorkers');
  const poll = async (wanted, ms) => {
    const end = Date.now() + ms;
    let last = await call('tabs_context_mcp', { createIfEmpty: true });
    while (last.failed !== wanted && Date.now() < end) {
      await new Promise((r) => setTimeout(r, 500));
      last = await call('tabs_context_mcp', { createIfEmpty: true });
    }
    return last;
  };
  assert.ok((await poll(true, 10_000)).failed, 'the extension was stopped');
  const again = await poll(false, 50_000);
  assert.ok(!again.failed, `did not reconnect after a restart: ${again.text}`);
  assert.equal(lines.filter((l) => l === 'approved').length, 1, 'no second pairing');
  ok('reconnects by itself after a restart, even with an old "no" saved');

  const tabs = await good('tabs_context_mcp', { createIfEmpty: true });
  const tabId = Number(/tabId (\d+)/.exec(tabs.text)[1]);
  await good('navigate', { tabId, url: `${site}/apply` });
  const page = await good('read_page', { tabId, filter: 'all' });
  assert.match(page.text, /heading "Node\.js Developer"/);
  assert.match(page.text, /"Attach resume" \[ref_\d+\] type="file" hidden/);
  assert.match(page.text, /\[Frame http:\/\/localhost/);
  ok('reads the page, its hidden file input and a frame from another site');

  const shot = await good('computer', { tabId, action: 'screenshot' });
  assert.equal(shot.image.mimeType, 'image/jpeg');
  assert.ok(shot.image.data.length > 3000);
  if (process.env.SHOT) writeFileSync(process.env.SHOT, Buffer.from(shot.image.data, 'base64'));
  ok('takes a screenshot');

  await good('computer', {
    tabId,
    action: 'left_click',
    ref: await refOf('Full name', 'Full name'),
  });
  await good('computer', { tabId, action: 'type', text: 'Ada Lovelace' });
  await good('form_input', { tabId, ref: await refOf('Country', 'Country'), value: 'India' });
  await good('form_input', { tabId, ref: await refOf('I agree', 'checkbox'), value: true });
  await good('file_upload', {
    tabId,
    ref: await refOf('attach resume', 'type="file"'),
    paths: [resume],
  });
  let text = (await good('get_page_text', { tabId })).text;
  assert.match(text, /name=Ada Lovelace;/);
  assert.match(text, /cv=Resume\.pdf:13;/);
  const filled = (await good('read_page', { tabId })).text;
  assert.match(filled, /combobox "Country.*value="India"/);
  assert.match(filled, /checkbox "I agree" \[ref_\d+\] type="checkbox" checked/);
  ok('types, picks an option, ticks a box and uploads to a hidden input');

  const late = await good('computer', {
    tabId,
    action: 'left_click',
    ref: await refOf('Upload another file', 'Upload another'),
  });
  assert.match(late.text, /call file_upload without a ref/);
  await good('file_upload', { tabId, paths: [resume] });
  text = (await good('get_page_text', { tabId })).text;
  assert.match(text, /late=Resume\.pdf;/);
  ok('uploads where the page makes its file input only when clicked');

  const password = await refOf('Password', 'Password');
  const refused = await call('form_input', { tabId, ref: password, value: 'x' });
  assert.ok(refused.failed && /password/i.test(refused.text));
  await good('computer', { tabId, action: 'left_click', ref: password });
  assert.ok((await call('computer', { tabId, action: 'type', text: 'x' })).failed);
  ok('never fills in a password');

  const captcha = refIn(
    (await good('read_page', { tabId, filter: 'all' })).text,
    'iframe "reCAPTCHA"',
  );
  const robot = await call('computer', { tabId, action: 'left_click', ref: captcha });
  assert.ok(robot.failed && /CAPTCHA/.test(robot.text), robot.text);
  ok('never clicks a CAPTCHA');

  const asked = await good('computer', {
    tabId,
    action: 'left_click',
    ref: await refOf('Ask me', 'Ask me'),
  });
  assert.match(asked.text, /confirm dialog: "Really submit\?".*Cancel/);
  ok('answers a page dialog with Cancel and says so');

  await good('computer', {
    tabId,
    action: 'left_click',
    ref: await refOf('Notice period', 'Notice'),
  });
  await good('computer', { tabId, action: 'type', text: '30 days' });
  await good('computer', {
    tabId,
    action: 'left_click',
    ref: await refOf('Submit application', 'Submit'),
  });
  text = (await good('get_page_text', { tabId })).text;
  assert.match(text, /Sent 30 days/);
  ok('clicks and types inside a scrolled frame from another site');

  await good('computer', {
    tabId,
    action: 'left_click',
    ref: await refOf('company site', 'company site'),
  });
  await new Promise((r) => setTimeout(r, 1000));
  const after = (await good('tabs_context_mcp')).text;
  assert.match(after, /"Done"/);
  ok('follows a link into a new tab');

  const mine = context.pages().find((p) => p.url() === 'about:blank');
  assert.ok(mine, "the user's own tab is still there");
  for (const other of after.matchAll(/tabId (\d+)/g)) {
    await good('tabs_close_mcp', { tabId: Number(other[1]) });
  }
  assert.match((await good('tabs_context_mcp')).text, /no open tabs/);
  assert.ok((await call('navigate', { tabId, url: site })).failed);
  assert.ok(!mine.isClosed());
  ok("closes its own tabs and leaves the user's alone");

  if (process.argv.includes('--claude')) {
    // The real Claude CLI with the arguments the app gives it. By hand only:
    // it needs a signed-in Claude Code.
    const config = path.join(work, 'mcp.json');
    writeFileSync(
      config,
      JSON.stringify({ mcpServers: { 'offerpath-chrome': { type: 'http', url, headers } } }),
    );
    const tools = [
      'tabs_context_mcp',
      'navigate',
      'read_page',
      'computer',
      'form_input',
      'tabs_close_mcp',
      'get_page_text',
    ];
    const claude = spawn(
      `claude -p --output-format json --permission-mode dontAsk --strict-mcp-config --no-chrome --tools "" --model haiku --max-turns 15 --mcp-config "${config}" --allowedTools ${tools.map((t) => `mcp__offerpath-chrome__${t}`).join(',')}`,
      { shell: true, cwd: work, stdio: ['pipe', 'pipe', 'inherit'] },
    );
    claude.stdin.end(
      `Open ${site}/apply in the browser, set "Full name" to Grace Hopper, take one screenshot, close the tab. Reply with only the page's main heading and the name you see in the screenshot.`,
    );
    let answer = '';
    for await (const chunk of claude.stdout) answer += chunk;
    const { result, permission_denials: denied } = JSON.parse(answer);
    console.log(result);
    assert.match(result, /Node\.js Developer[\s\S]*Grace Hopper/);
    assert.equal(denied?.length ?? 0, 0);
    ok('the Claude CLI uses it');
  }
  console.log('all good');
} finally {
  await context?.close();
  bridge?.kill();
  server.close();
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
