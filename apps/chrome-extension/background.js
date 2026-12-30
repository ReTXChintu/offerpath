// The Offerpath extension: does what the Offerpath desktop app on this
// computer asks, in tabs it opened itself, in the one Chrome profile it was
// paired from. It talks only to 127.0.0.1. Every decision (which tasks run,
// what is allowed) is the app's: see docs/browser-extension.md.

import { callPageTool, installPageTools } from './page.js';

const PORTS = [47651, 47652, 47653];
const PROTOCOL = 1;
const VERSION = chrome.runtime.getManifest().version;

// ---- the connection ------------------------------------------------------------

let socket = null;
let connecting = false;
/** What the popup shows: OFFLINE, PAIRING, CONNECTED, REFUSED or OUTDATED. */
let status = { state: 'OFFLINE' };

function setStatus(next) {
  status = next;
  const badge = { CONNECTED: '', PAIRING: '?', REFUSED: '!', OUTDATED: '!', OFFLINE: '' };
  void chrome.action.setBadgeText({ text: badge[next.state] ?? '' });
  void chrome.action.setBadgeBackgroundColor({ color: '#4f7cff' });
  chrome.runtime.sendMessage({ type: 'status', status }).catch(() => {});
}

function open(port) {
  return new Promise((resolve) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/extension`);
    const timer = setTimeout(() => ws.close(), 3000);
    ws.onopen = () => {
      clearTimeout(timer);
      resolve(ws);
    };
    ws.onerror = ws.onclose = () => {
      clearTimeout(timer);
      resolve(null);
    };
  });
}

async function connect(asked = false) {
  if (connecting || socket) return;
  // Set before the first wait: Chrome calls this twice when the extension
  // loads, and two connections showed one profile as two in the app.
  connecting = true;
  try {
    const saved = await chrome.storage.local.get(['token', 'refused', 'installId']);
    // The user said no in the app: don't ask again until they click Connect.
    // A profile that holds a token was paired after that "no", so it is old.
    if (saved.refused && !asked && !saved.token) {
      setStatus({ state: 'REFUSED' });
      return;
    }
    if (!saved.installId) {
      saved.installId = crypto.randomUUID();
      await chrome.storage.local.set({ installId: saved.installId });
    }
    if (asked || saved.refused) await chrome.storage.local.remove('refused');
    const profile = await chrome.identity.getProfileUserInfo({ accountStatus: 'ANY' });
    let ws = null;
    for (const port of PORTS) {
      ws = await open(port);
      if (ws) break;
    }
    if (!ws) {
      setStatus({ state: 'OFFLINE' });
      return;
    }
    socket = ws;
    ws.onmessage = (event) => void receive(ws, JSON.parse(event.data));
    ws.onerror = null;
    ws.onclose = () => {
      if (socket === ws) socket = null;
      if (status.state !== 'REFUSED' && status.state !== 'OUTDATED')
        setStatus({ state: 'OFFLINE' });
    };
    ws.send(
      JSON.stringify({
        type: 'hello',
        protocol: PROTOCOL,
        version: VERSION,
        installId: saved.installId,
        email: profile.email ?? '',
        token: saved.token ?? null,
      }),
    );
  } finally {
    connecting = false;
  }
}

async function receive(ws, message) {
  switch (message.type) {
    case 'ping':
      ws.send(JSON.stringify({ type: 'pong' }));
      return;
    case 'pair':
      setStatus({ state: 'PAIRING', code: message.code });
      return;
    case 'paired':
      await chrome.storage.local.set({ token: message.token });
      await chrome.storage.local.remove('refused');
      return;
    case 'ready':
      setStatus({ state: 'CONNECTED' });
      return;
    case 'refused':
      // Only the connection in use speaks for this profile.
      if (ws === socket) {
        await chrome.storage.local.remove('token');
        await chrome.storage.local.set({ refused: true });
        setStatus({ state: 'REFUSED' });
      }
      ws.close();
      return;
    case 'reload': {
      // The app updated the files on disk. Reload them once per version, so a
      // copy loaded from another folder can't end up reloading for ever.
      const { reloadedFor } = await chrome.storage.local.get('reloadedFor');
      if (reloadedFor === message.version) {
        setStatus({ state: 'OUTDATED' });
        return;
      }
      await chrome.storage.local.set({ reloadedFor: message.version });
      chrome.runtime.reload();
      return;
    }
    case 'call': {
      let reply;
      try {
        const run = METHODS[message.method];
        if (!run) throw new Error(`Unknown action ${message.method}`);
        reply = { result: await run(message.params ?? {}) };
      } catch (e) {
        reply = { error: e instanceof Error ? e.message : String(e) };
      }
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'reply', id: message.id, ...reply }));
      }
      return;
    }
  }
}

chrome.runtime.onMessage.addListener((message, _sender, respond) => {
  if (message.type === 'get-status') respond(status);
  if (message.type === 'connect') {
    void connect(true);
    respond(status);
  }
});
chrome.alarms.onAlarm.addListener(() => void connect());
chrome.runtime.onStartup.addListener(() => void connect());
chrome.runtime.onInstalled.addListener(() => void connect());
void chrome.alarms.create('connect', { periodInMinutes: 0.5 });
void connect();

// ---- Offerpath's own tabs --------------------------------------------------------

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The tabs Offerpath opened. Nothing else in the browser is ever touched. */
async function ownTabs() {
  const { tabs = [] } = await chrome.storage.session.get('tabs');
  const open = await Promise.all(tabs.map((id) => chrome.tabs.get(id).catch(() => null)));
  return open.filter(Boolean);
}

// One change at a time: two tabs opening together must not lose each other.
let saving = Promise.resolve();
function changeTabs(change) {
  saving = saving.then(async () => {
    const { tabs = [] } = await chrome.storage.session.get('tabs');
    await chrome.storage.session.set({ tabs: [...new Set(change(tabs))] });
  });
  return saving;
}

const info = (tab) => ({
  id: tab.id,
  title: tab.title ?? '',
  url: tab.url || tab.pendingUrl || '',
});

async function ownTab(tabId) {
  const tab = (await ownTabs()).find((t) => t.id === tabId);
  if (!tab) {
    throw new Error(
      `Tab ${tabId} is not one of Offerpath's tabs. Call tabs_context_mcp to see them.`,
    );
  }
  return tab;
}

/** Offerpath's tabs live in a window of their own, so the user's stays theirs. */
async function openTab() {
  const current = (await ownTabs())[0];
  let tab;
  if (current) {
    tab = await chrome.tabs.create({
      windowId: current.windowId,
      active: true,
      url: 'about:blank',
    });
  } else {
    const window = await chrome.windows.create({
      url: 'about:blank',
      focused: false,
      width: 1360,
      height: 900,
    });
    tab = window.tabs[0];
  }
  await changeTabs((tabs) => [...tabs, tab.id]);
  await group(tab);
  return tab;
}

async function group(tab) {
  try {
    const [existing] = await chrome.tabGroups.query({ windowId: tab.windowId, title: 'Offerpath' });
    const groupId = await chrome.tabs.group({
      tabIds: tab.id,
      ...(existing ? { groupId: existing.id } : { createProperties: { windowId: tab.windowId } }),
    });
    await chrome.tabGroups.update(groupId, { title: 'Offerpath', color: 'blue' });
  } catch {
    // The label only helps the user recognise the tabs.
  }
}

// "Apply on company site" opens a new tab: it belongs to the same task.
chrome.tabs.onCreated.addListener(async (tab) => {
  if (tab.openerTabId === undefined) return;
  const { tabs = [] } = await chrome.storage.session.get('tabs');
  if (tabs.includes(tab.openerTabId)) await changeTabs((all) => [...all, tab.id]);
});
chrome.tabs.onRemoved.addListener((tabId) => {
  attached.delete(tabId);
  scales.delete(tabId);
  void changeTabs((tabs) => tabs.filter((id) => id !== tabId));
});

async function settled(tabId, timeout = 20_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === 'complete') return tab;
    await wait(150);
  }
  return chrome.tabs.get(tabId);
}

// ---- the page's own tools (page.js) ------------------------------------------------

async function frames(tabId) {
  const all = (await chrome.webNavigation.getAllFrames({ tabId })) ?? [];
  return all.filter((f) => /^(https?:|about:(blank|srcdoc))/.test(f.url) && !f.errorOccurred);
}

async function inFrame(tabId, frameId, name, ...args) {
  const target = { tabId, frameIds: [frameId] };
  await chrome.scripting.executeScript({
    target,
    injectImmediately: true,
    func: installPageTools,
    args: [frameId],
  });
  const [result] = await chrome.scripting.executeScript({
    target,
    injectImmediately: true,
    func: callPageTool,
    args: [name, args],
  });
  if (result?.result?.error) throw new Error(result.result.error);
  return result?.result?.value;
}

/** Runs a tool in every frame that lets us; frames that don't are left out. */
async function inAllFrames(tabId, name, ...args) {
  const out = await Promise.all(
    (await frames(tabId)).map(async (frame) => {
      try {
        return { frame, value: await inFrame(tabId, frame.frameId, name, ...args) };
      } catch {
        return null;
      }
    }),
  );
  return out.filter(Boolean);
}

const frameOf = (ref) => Number(/^ref_f(\d+)_/.exec(ref)?.[1] ?? 0);

/** Where a frame's top-left corner is in the tab's viewport. */
async function frameOrigin(tabId, frameId, point) {
  const byId = new Map((await frames(tabId)).map((f) => [f.frameId, f]));
  let x = 0;
  let y = 0;
  for (let id = frameId; id !== 0;) {
    const parent = byId.get(id)?.parentFrameId;
    if (parent === undefined || parent < 0)
      throw new Error('That frame is gone. Read the page again.');
    const hello = crypto.randomUUID();
    await inFrame(tabId, parent, 'frameOffset', hello);
    await inFrame(tabId, id, 'hello', hello);
    let offset = null;
    for (let i = 0; i < 20 && !offset; i++) {
      offset = await inFrame(tabId, parent, 'frameOffset', hello);
      if (!offset) await wait(25);
    }
    if (!offset)
      throw new Error("Couldn't find where that frame is on the page. Click by coordinate.");
    await inFrame(tabId, parent, 'bringPoint', hello, point.x + x, point.y + y);
    offset = await inFrame(tabId, parent, 'frameOffset', hello);
    x += offset.x;
    y += offset.y;
    id = parent;
  }
  return { x, y };
}

// ---- mouse, keyboard and pictures (Chrome's debugger) --------------------------------

const attached = new Map();
/** CSS pixels per screenshot pixel, from the tab's last screenshot. */
const scales = new Map();

function command(target, method, params = {}, timeout = 15_000) {
  return Promise.race([
    chrome.debugger.sendCommand(target, method, params),
    wait(timeout).then(() => {
      throw new Error(
        `The page didn't respond in time (${method}). Take a screenshot and try again.`,
      );
    }),
  ]);
}

async function attach(tabId) {
  if (attached.has(tabId)) return attached.get(tabId);
  const state = { chooser: null, notes: [] };
  await chrome.debugger.attach({ tabId }, '1.3').catch((e) => {
    // Still attached from before the service worker restarted.
    if (!/already attached/i.test(e.message)) throw e;
  });
  attached.set(tabId, state);
  await command({ tabId }, 'Page.enable');
  await prepareTarget({ tabId });
  await command({ tabId }, 'Emulation.setFocusEmulationEnabled', { enabled: true });
  // Chrome now shows its "debugging this browser" bar, which moves the page.
  await wait(500);
  return state;
}

/** No system file window ever opens: the click's file input is remembered instead. */
async function prepareTarget(target) {
  await command(target, 'Page.setInterceptFileChooserDialog', { enabled: true });
  await command(target, 'Target.setAutoAttach', {
    autoAttach: true,
    waitForDebuggerOnStart: false,
    flatten: true,
  });
}

chrome.debugger.onDetach.addListener(({ tabId }) => attached.delete(tabId));
chrome.debugger.onEvent.addListener((source, method, params) => {
  const state = attached.get(source.tabId);
  if (!state) return;
  if (method === 'Page.fileChooserOpened') {
    state.chooser = { target: source, node: params.backendNodeId };
  } else if (method === 'Target.attachedToTarget' && params.targetInfo.type === 'iframe') {
    const target = { tabId: source.tabId, sessionId: params.sessionId };
    void command(target, 'Page.enable')
      .then(() => prepareTarget(target))
      .catch(() => {});
  } else if (method === 'Page.javascriptDialogOpening') {
    // "Leave this page?" and plain alerts are closed; a real question is
    // answered No, because only the candidate can answer it.
    const accept = params.type === 'alert' || params.type === 'beforeunload';
    state.notes.push(
      `The page showed a ${params.type} dialog: "${params.message.slice(0, 300)}". It was ${accept ? 'closed' : 'answered with Cancel'}.`,
    );
    void command(source, 'Page.handleJavaScriptDialog', { accept }).catch(() => {});
  }
});

const text = (value) => ({ type: 'text', text: value });

/** Adds what happened on the side (dialogs, a file chooser) to a result. */
function withNotes(state, content) {
  const notes = state.notes.splice(0);
  return notes.length ? [...content, text(notes.join('\n'))] : content;
}

async function screenshot(tabId, region) {
  await attach(tabId);
  const { cssVisualViewport: view } = await command({ tabId }, 'Page.getLayoutMetrics');
  const width = view.clientWidth;
  const height = view.clientHeight;
  const shrink = Math.min(1, 1400 / width);
  const [{ result: ratio } = {}] = await chrome.scripting
    .executeScript({ target: { tabId }, func: () => devicePixelRatio })
    .catch(() => []);
  let clip = { x: view.pageX, y: view.pageY, width, height, scale: shrink / (ratio || 1) };
  if (region) {
    const s = scales.get(tabId) ?? 1;
    const [x0, y0, x1, y1] = region.map((n) => n * s);
    if (!(x1 > x0 && y1 > y0)) throw new Error('region must be [x0, y0, x1, y1]');
    clip = {
      x: view.pageX + x0,
      y: view.pageY + y0,
      width: x1 - x0,
      height: y1 - y0,
      scale: Math.min(3, 1400 / (x1 - x0)) / (ratio || 1),
    };
  } else {
    scales.set(tabId, 1 / shrink);
  }
  const { data } = await command({ tabId }, 'Page.captureScreenshot', {
    format: 'jpeg',
    quality: 80,
    clip,
  });
  return { type: 'image', data, mimeType: 'image/jpeg' };
}

async function pointOf(tabId, { ref, coordinate }) {
  if (ref) {
    const frameId = frameOf(ref);
    const point = await inFrame(tabId, frameId, 'locate', ref, true);
    const origin = await frameOrigin(tabId, frameId, point);
    return { x: origin.x + point.x, y: origin.y + point.y, frameId, inner: point };
  }
  if (!Array.isArray(coordinate) || coordinate.length !== 2) {
    throw new Error('Give a ref or a coordinate [x, y].');
  }
  const s = scales.get(tabId) ?? 1;
  return { x: coordinate[0] * s, y: coordinate[1] * s, frameId: 0 };
}

async function refuseCaptcha(tabId, point) {
  const hit =
    (await inFrame(tabId, 0, 'captchaAt', point.x, point.y).catch(() => false)) ||
    (point.inner &&
      (await inFrame(tabId, point.frameId, 'captchaAt', point.inner.x, point.inner.y).catch(
        () => false,
      )));
  if (hit) {
    throw new Error(
      'This is a CAPTCHA. Offerpath never clicks them: stop and report MANUAL_ACTION_REQUIRED, leaving the tab open.',
    );
  }
}

const mouse = (tabId, type, point, extra = {}) =>
  command({ tabId }, 'Input.dispatchMouseEvent', { type, x: point.x, y: point.y, ...extra });

async function click(tabId, point, { button = 'left', count = 1, modifiers = 0 } = {}) {
  const state = await attach(tabId);
  await refuseCaptcha(tabId, point);
  state.chooser = null;
  await mouse(tabId, 'mouseMoved', point);
  for (let clickCount = 1; clickCount <= count; clickCount++) {
    const options = { button, clickCount, modifiers, buttons: button === 'left' ? 1 : 2 };
    await mouse(tabId, 'mousePressed', point, options);
    await mouse(tabId, 'mouseReleased', point, { ...options, buttons: 0 });
  }
  await wait(300);
  return state.chooser
    ? 'Clicked. The page asked for a file: call file_upload without a ref to give it one.'
    : 'Clicked';
}

const KEYS = {
  enter: ['Enter', 'Enter', 13, '\r'],
  return: ['Enter', 'Enter', 13, '\r'],
  tab: ['Tab', 'Tab', 9],
  escape: ['Escape', 'Escape', 27],
  esc: ['Escape', 'Escape', 27],
  backspace: ['Backspace', 'Backspace', 8],
  delete: ['Delete', 'Delete', 46],
  space: [' ', 'Space', 32, ' '],
  arrowup: ['ArrowUp', 'ArrowUp', 38],
  arrowdown: ['ArrowDown', 'ArrowDown', 40],
  arrowleft: ['ArrowLeft', 'ArrowLeft', 37],
  arrowright: ['ArrowRight', 'ArrowRight', 39],
  up: ['ArrowUp', 'ArrowUp', 38],
  down: ['ArrowDown', 'ArrowDown', 40],
  left: ['ArrowLeft', 'ArrowLeft', 37],
  right: ['ArrowRight', 'ArrowRight', 39],
  home: ['Home', 'Home', 36],
  end: ['End', 'End', 35],
  pageup: ['PageUp', 'PageUp', 33],
  pagedown: ['PageDown', 'PageDown', 34],
};
const MODIFIERS = { alt: 1, ctrl: 2, control: 2, meta: 4, cmd: 4, shift: 8 };

const modifiersOf = (names) => names.reduce((sum, n) => sum | (MODIFIERS[n.toLowerCase()] ?? 0), 0);

async function pressKey(tabId, combo) {
  const parts = combo === '+' ? ['+'] : combo.split('+');
  const name = parts.pop();
  const modifiers = modifiersOf(parts);
  const known = KEYS[name.toLowerCase()];
  if (!known && name.length !== 1) throw new Error(`Unknown key "${name}"`);
  const upper = name.toUpperCase();
  const [key, code, windowsVirtualKeyCode, typed] = known ?? [
    name,
    /[A-Z]/.test(upper) ? `Key${upper}` : /\d/.test(name) ? `Digit${name}` : '',
    /[A-Z0-9]/.test(upper) ? upper.charCodeAt(0) : 0,
    modifiers & ~8 ? undefined : name,
  ];
  const base = { key, code, windowsVirtualKeyCode, modifiers };
  await command({ tabId }, 'Input.dispatchKeyEvent', {
    ...base,
    type: typed ? 'keyDown' : 'rawKeyDown',
    ...(typed ? { text: typed } : {}),
  });
  await command({ tabId }, 'Input.dispatchKeyEvent', { ...base, type: 'keyUp' });
}

async function refusePassword(tabId) {
  if ((await inAllFrames(tabId, 'focusedPassword')).some((r) => r.value)) {
    throw new Error('A password field is focused. Only the candidate may type a password.');
  }
}

async function typeText(tabId, value) {
  await refusePassword(tabId);
  // Long text goes in at once; short text key by key, because search boxes
  // and pickers listen for keys.
  for (const [i, line] of value.split('\n').entries()) {
    if (i > 0) await pressKey(tabId, 'Enter');
    if (line.length > 80 || /[^\x20-\x7e]/.test(line)) {
      await command({ tabId }, 'Input.insertText', { text: line });
    } else {
      for (const char of line) await pressKey(tabId, char === ' ' ? 'space' : char);
    }
  }
}

const COMPUTER = {
  screenshot: async (tabId) => [await screenshot(tabId)],
  zoom: async (tabId, p) => [await screenshot(tabId, p.region ?? [])],
  left_click: async (tabId, p) => [
    text(
      await click(tabId, await pointOf(tabId, p), {
        modifiers: modifiersOf((p.text ?? '').split('+')),
      }),
    ),
  ],
  right_click: async (tabId, p) => [
    text(await click(tabId, await pointOf(tabId, p), { button: 'right' })),
  ],
  double_click: async (tabId, p) => [
    text(await click(tabId, await pointOf(tabId, p), { count: 2 })),
  ],
  triple_click: async (tabId, p) => [
    text(await click(tabId, await pointOf(tabId, p), { count: 3 })),
  ],
  hover: async (tabId, p) => {
    await mouse(tabId, 'mouseMoved', await pointOf(tabId, p));
    return [text('Hovering')];
  },
  left_click_drag: async (tabId, p) => {
    const from = await pointOf(tabId, { coordinate: p.start_coordinate });
    const to = await pointOf(tabId, p);
    await refuseCaptcha(tabId, from);
    await mouse(tabId, 'mouseMoved', from);
    await mouse(tabId, 'mousePressed', from, { button: 'left', buttons: 1, clickCount: 1 });
    for (let i = 1; i <= 8; i++) {
      const step = { x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 };
      await mouse(tabId, 'mouseMoved', step, { button: 'left', buttons: 1 });
    }
    await mouse(tabId, 'mouseReleased', to, { button: 'left', clickCount: 1 });
    return [text('Dragged')];
  },
  type: async (tabId, p) => {
    await typeText(tabId, String(p.text ?? ''));
    return [text(`Typed ${String(p.text ?? '').length} characters`)];
  },
  key: async (tabId, p) => {
    const keys = String(p.text ?? '')
      .split(' ')
      .filter(Boolean);
    if (!keys.length) throw new Error('Give the key in text, for example "Enter" or "ctrl+a".');
    if (keys.some((k) => k.length === 1)) await refusePassword(tabId);
    for (let i = 0; i < Math.min(p.repeat ?? 1, 100); i++) {
      for (const key of keys) await pressKey(tabId, key);
    }
    return [text(`Pressed ${p.text}`)];
  },
  scroll: async (tabId, p) => {
    const point = p.coordinate || p.ref ? await pointOf(tabId, p) : { x: 400, y: 400 };
    const amount = Math.min(p.scroll_amount ?? 3, 20) * 100;
    const [deltaX, deltaY] = {
      up: [0, -amount],
      down: [0, amount],
      left: [-amount, 0],
      right: [amount, 0],
    }[p.scroll_direction ?? 'down'];
    await mouse(tabId, 'mouseWheel', point, { deltaX, deltaY });
    await wait(300);
    return [text(`Scrolled ${p.scroll_direction ?? 'down'}`)];
  },
  scroll_to: async (tabId, p) => {
    await pointOf(tabId, { ref: p.ref ?? '' });
    return [text('Scrolled to it')];
  },
};

// ---- what the app can ask for --------------------------------------------------------

const limit = (value, max) =>
  value.length > max ? `${value.slice(0, max)}\n… (cut at ${max} characters)` : value;

const METHODS = {
  tab_info: async ({ tabId }) => info(await ownTab(tabId)),

  tabs_context_mcp: async ({ createIfEmpty }) => {
    let tabs = await ownTabs();
    if (!tabs.length && createIfEmpty) tabs = [await openTab()];
    return { tabs: tabs.map(info) };
  },

  tabs_create_mcp: async () => ({ tabs: [info(await openTab())] }),

  tabs_close_mcp: async ({ tabId }) => {
    await ownTab(tabId);
    await chrome.tabs.remove(tabId);
    return { content: [text(`Closed tab ${tabId}`)] };
  },

  navigate: async ({ tabId, url }) => {
    await ownTab(tabId);
    if (url === 'back') await chrome.tabs.goBack(tabId);
    else if (url === 'forward') await chrome.tabs.goForward(tabId);
    else await chrome.tabs.update(tabId, { url, active: true });
    await wait(400);
    const tab = await settled(tabId);
    return { content: [text(`Now at ${tab.url} ("${tab.title}")`)] };
  },

  get_page_text: async ({ tabId }) => {
    const tab = await ownTab(tabId);
    const parts = (await inAllFrames(tabId, 'pageText'))
      .filter((r) => r.value)
      .map((r) => (r.frame.frameId === 0 ? r.value : `\n[Frame ${r.frame.url}]\n${r.value}`));
    return {
      content: [text(limit(`${tab.title}\n${tab.url}\n\n${parts.join('\n')}`, 60_000))],
    };
  },

  read_page: async ({ tabId, filter, ref_id: ref, depth, max_chars: max = 50_000 }) => {
    await ownTab(tabId);
    const options = { filter: filter === 'all' ? 'all' : 'interactive', ref, depth };
    if (ref) {
      return {
        content: [text(limit(await inFrame(tabId, frameOf(ref), 'readPage', options), max))],
      };
    }
    const parts = (await inAllFrames(tabId, 'readPage', options))
      .filter((r) => r.value)
      .map((r) => (r.frame.frameId === 0 ? r.value : `[Frame ${r.frame.url}]\n${r.value}`));
    return { content: [text(limit(parts.join('\n\n') || 'Nothing to show yet.', max))] };
  },

  find: async ({ tabId, query }) => {
    await ownTab(tabId);
    const found = (await inAllFrames(tabId, 'find', String(query ?? '')))
      .flatMap((r) => r.value)
      .sort((a, b) => b.score - a.score)
      .slice(0, 20);
    return {
      content: [
        text(
          found.length
            ? found.map((f) => f.line).join('\n')
            : 'No element has those words. Use read_page to see what is there.',
        ),
      ],
    };
  },

  form_input: async ({ tabId, ref, value }) => {
    await ownTab(tabId);
    return { content: [text(await inFrame(tabId, frameOf(ref), 'formInput', ref, value))] };
  },

  file_upload: async ({ tabId, ref, files }) => {
    await ownTab(tabId);
    if (ref) return { content: [text(await inFrame(tabId, frameOf(ref), 'upload', ref, files))] };
    const chooser = attached.get(tabId)?.chooser;
    if (!chooser) {
      throw new Error('Give the ref of a file input, or click the upload button first.');
    }
    // The input may not even be on the page (made by the click), so the files
    // are put on the very element the page asked with.
    const { object } = await command(chooser.target, 'DOM.resolveNode', {
      backendNodeId: chooser.node,
    });
    const result = await command(chooser.target, 'Runtime.callFunctionOn', {
      objectId: object.objectId,
      arguments: [{ value: files }],
      functionDeclaration: `function (files) {
        const data = new DataTransfer();
        for (const f of files) {
          const bytes = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0));
          data.items.add(new File([bytes], f.name, { type: f.mime }));
        }
        this.files = data.files;
        this.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
        this.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
      }`,
    });
    if (result.exceptionDetails) throw new Error('The page did not take the file.');
    attached.get(tabId).chooser = null;
    return { content: [text(`Attached ${files.map((f) => f.name).join(', ')}`)] };
  },

  computer: async (params) => {
    const { tabId, action } = params;
    await ownTab(tabId);
    const run = COMPUTER[action];
    if (!run) throw new Error(`Unknown action "${action}"`);
    const state = await attach(tabId);
    return { content: withNotes(state, await run(tabId, params)) };
  },
};
