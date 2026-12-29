// What runs inside a page. `installPageTools` is injected into every frame, in
// the extension's isolated world, so the page can't see or change it. It must
// be self-contained: Chrome serialises it, so nothing outside it is available.

/** Puts `globalThis.__offerpath` in the frame, once per document. */
export function installPageTools(frameId) {
  if (globalThis.__offerpath) return;

  const refs = new Map();
  const ids = new WeakMap();
  const frameRects = new Map();
  let next = 1;

  const prefix = frameId === 0 ? 'ref_' : `ref_f${frameId}_`;
  const clean = (text, max = 160) => (text ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

  function refOf(el) {
    let id = ids.get(el);
    if (!id) {
      id = prefix + next++;
      ids.set(el, id);
      refs.set(id, new WeakRef(el));
    }
    return id;
  }

  function byRef(ref) {
    const el = refs.get(ref)?.deref();
    if (!el || !el.isConnected) {
      throw new Error(`${ref} is no longer on the page. Read the page again for fresh refs.`);
    }
    return el;
  }

  /** Children, going through shadow roots (closed ones too) and slots. */
  function childrenOf(el) {
    const root = el.shadowRoot ?? globalThis.chrome?.dom?.openOrClosedShadowRoot?.(el);
    if (root) return [...root.children];
    if (el.localName === 'slot') {
      const assigned = el.assignedElements();
      if (assigned.length) return assigned;
    }
    return [...el.children];
  }

  function isVisible(el) {
    if (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true })) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  const ROLES = {
    a: 'link',
    button: 'button',
    select: 'combobox',
    textarea: 'textbox',
    summary: 'button',
    img: 'image',
    nav: 'navigation',
    main: 'main',
    form: 'form',
    dialog: 'dialog',
    iframe: 'iframe',
    ul: 'list',
    ol: 'list',
    li: 'listitem',
    table: 'table',
    label: 'label',
  };
  const INPUT_ROLES = {
    checkbox: 'checkbox',
    radio: 'radio',
    button: 'button',
    submit: 'button',
    reset: 'button',
    image: 'button',
    file: 'button',
    range: 'slider',
    number: 'spinbutton',
    search: 'searchbox',
  };

  function roleOf(el) {
    const explicit = el.getAttribute('role');
    if (explicit) return explicit.split(' ')[0];
    if (el.localName === 'input') return INPUT_ROLES[el.type] ?? 'textbox';
    if (/^h[1-6]$/.test(el.localName)) return 'heading';
    if (el.isContentEditable && !el.parentElement?.isContentEditable) return 'textbox';
    return ROLES[el.localName] ?? '';
  }

  function isInteractive(el) {
    if (el.localName === 'input') return el.type !== 'hidden';
    if (['button', 'select', 'textarea', 'summary'].includes(el.localName)) return true;
    if (el.localName === 'a') return el.hasAttribute('href');
    if (el.isContentEditable && !el.parentElement?.isContentEditable) return true;
    const role = el.getAttribute('role');
    if (
      role &&
      /^(button|link|checkbox|radio|switch|tab|menuitem|menuitemcheckbox|menuitemradio|option|combobox|textbox|searchbox|slider|spinbutton)$/.test(
        role,
      )
    ) {
      return true;
    }
    return el.hasAttribute('onclick') || (el.tabIndex >= 0 && el.hasAttribute('tabindex'));
  }

  function byIds(el, attribute) {
    const root = el.getRootNode();
    return (el.getAttribute(attribute) ?? '')
      .split(/\s+/)
      .filter(Boolean)
      .map((id) => root.getElementById?.(id)?.textContent ?? '')
      .join(' ');
  }

  function nameOf(el) {
    const field = ['input', 'select', 'textarea'].includes(el.localName);
    const candidates = [
      byIds(el, 'aria-labelledby'),
      el.getAttribute('aria-label'),
      field ? [...(el.labels ?? [])].map((l) => l.textContent).join(' ') : '',
      field ? el.getAttribute('placeholder') : '',
      ['button', 'submit', 'reset'].includes(el.type) ? el.value : '',
      el.getAttribute('alt'),
      field ? '' : el.innerText,
      el.getAttribute('title'),
      field ? el.getAttribute('name') : '',
    ];
    for (const c of candidates) {
      const text = clean(c);
      if (text) return text;
    }
    return '';
  }

  function stateOf(el) {
    const out = [];
    const type = el.localName === 'input' ? el.type : el.localName === 'button' ? '' : null;
    if (type) out.push(`type="${type}"`);
    if (el.localName === 'a' && el.href) out.push(`href="${el.href.slice(0, 200)}"`);
    if (el.localName === 'iframe' && el.src) out.push(`src="${el.src.slice(0, 200)}"`);
    if (type === 'password') {
      // Never read out a password, not even its length.
      if (el.value) out.push('filled');
    } else if (type === 'file') {
      const names = [...el.files].map((f) => f.name).join(', ');
      if (names) out.push(`files="${names}"`);
    } else if (type === 'checkbox' || type === 'radio') {
      if (el.checked) out.push('checked');
    } else if (el.localName === 'select') {
      out.push(`value="${clean(el.selectedOptions[0]?.textContent)}"`);
      out.push(
        `options=[${[...el.options]
          .slice(0, 60)
          .map((o) => clean(o.textContent, 60))
          .join(' | ')}]`,
      );
    } else if ('value' in el && type !== null && el.value) {
      out.push(`value="${clean(el.value)}"`);
    }
    if (el.getAttribute('aria-checked') === 'true') out.push('checked');
    if (el.getAttribute('aria-selected') === 'true') out.push('selected');
    if (el.getAttribute('aria-expanded')) out.push(`expanded=${el.getAttribute('aria-expanded')}`);
    if (el.required || el.getAttribute('aria-required') === 'true') out.push('required');
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') out.push('disabled');
    if (el.getAttribute('aria-invalid') === 'true') out.push('invalid');
    return out.join(' ');
  }

  const describe = (el) =>
    [roleOf(el) || el.localName, `"${nameOf(el)}"`, `[${refOf(el)}]`, stateOf(el)]
      .filter(Boolean)
      .join(' ');

  const SKIPPED = new Set(['script', 'style', 'noscript', 'template', 'head', 'meta', 'link']);

  function readPage({ filter = 'interactive', ref, depth = 40 } = {}) {
    const lines = [];
    const all = filter === 'all';
    const walk = (el, level) => {
      if (level > depth || SKIPPED.has(el.localName)) return;
      const interactive = isInteractive(el);
      const isFile = el.localName === 'input' && el.type === 'file';
      // Upload buttons nearly always hide the real file input: list it anyway.
      const shown = isVisible(el);
      if (!shown && !isFile) {
        // A zero-size wrapper can still hold visible children.
        const style = getComputedStyle(el);
        if (style.display === 'none') {
          for (const file of el.querySelectorAll('input[type=file]')) {
            lines.push(`${'  '.repeat(Math.min(level, 12))}${describe(file)} hidden`);
          }
          return;
        }
      }
      let nextLevel = level;
      const heading = /^h[1-6]$/.test(el.localName);
      const structural = all && ROLES[el.localName] && (el.localName !== 'label' || shown);
      if (
        (interactive && (shown || isFile)) ||
        el.localName === 'iframe' ||
        heading ||
        structural
      ) {
        const container = ['ul', 'ol', 'nav', 'main', 'form', 'table', 'dialog'].includes(
          el.localName,
        );
        const text = container ? `${roleOf(el)} [${refOf(el)}]` : describe(el);
        lines.push(`${'  '.repeat(Math.min(level, 12))}${text}${shown ? '' : ' hidden'}`);
        nextLevel = level + 1;
      } else if (all) {
        const own = clean(
          [...el.childNodes]
            .filter((n) => n.nodeType === Node.TEXT_NODE)
            .map((n) => n.textContent)
            .join(' '),
          300,
        );
        if (own && shown) lines.push(`${'  '.repeat(Math.min(level, 12))}text "${own}"`);
      }
      if (el.localName !== 'select' && el.localName !== 'svg') {
        for (const child of childrenOf(el)) walk(child, nextLevel);
      }
    };
    walk(ref ? byRef(ref) : (document.body ?? document.documentElement), 0);
    return lines.join('\n');
  }

  function pageText() {
    const main = document.querySelector('main, article, [role=main]');
    const whole = document.body?.innerText ?? '';
    const text = main?.innerText ?? '';
    // A <main> that holds little of the page (a shell) isn't the content.
    return (text.length > 400 && text.length > whole.length * 0.3 ? text : whole)
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  const words = (text) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const FILLER = new Set(['the', 'a', 'an', 'of', 'for', 'to', 'in', 'on', 'and', 'or', 'with']);

  /** The elements whose role, name and attributes share the most words with the query. */
  function find(query) {
    const wanted = [...new Set(words(query))].filter((w) => !FILLER.has(w));
    const phrase = clean(query).toLowerCase();
    const found = [];
    const visit = (el) => {
      if (SKIPPED.has(el.localName)) return;
      const isFile = el.localName === 'input' && el.type === 'file';
      const candidate =
        isInteractive(el) || /^h[1-6]$/.test(el.localName) || el.localName === 'label';
      if (candidate && (isFile || isVisible(el))) {
        const name = nameOf(el);
        const text = [
          roleOf(el),
          name,
          el.type,
          el.id,
          el.getAttribute('name'),
          el.getAttribute('placeholder'),
          isFile ? 'file upload input attach resume cv' : '',
          el.localName === 'input' ? 'input field' : '',
          el.localName === 'select' ? 'dropdown select field' : '',
        ].join(' ');
        const have = new Set(words(text));
        let score = 0;
        for (const w of wanted) {
          if (have.has(w)) score += 2;
          else if (
            w.length > 3 &&
            [...have].some((h) => h.startsWith(w) || (w.startsWith(h) && h.length > 3))
          )
            score += 1;
        }
        if (name && phrase.includes(name.toLowerCase()) && name.length > 2) score += 2;
        if (name && name.toLowerCase().includes(phrase)) score += 3;
        if (score > 0) found.push({ score, line: describe(el) + (isVisible(el) ? '' : ' hidden') });
      }
      for (const child of childrenOf(el)) visit(child);
    };
    if (document.body) visit(document.body);
    return found.sort((a, b) => b.score - a.score).slice(0, 20);
  }

  const fire = (el, ...types) => {
    for (const type of types) {
      el.dispatchEvent(new Event(type, { bubbles: true, composed: true }));
    }
  };

  /** Sets a value the way typing does, so React and friends notice. */
  function setNative(el, value) {
    const proto =
      el.localName === 'textarea' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
  }

  function formInput(ref, value) {
    let el = byRef(ref);
    if (el.localName === 'label' && el.control) el = el.control;
    if (el.localName === 'input' && el.type === 'password') {
      throw new Error('This is a password field. Only the candidate may fill it in.');
    }
    if (el.disabled) throw new Error(`${ref} is disabled.`);
    el.scrollIntoView({ block: 'center' });
    el.focus();
    if (el.localName === 'select') {
      const want = clean(String(value)).toLowerCase();
      const options = [...el.options];
      const match =
        options.find((o) => clean(o.textContent).toLowerCase() === want || o.value === value) ??
        options.find((o) => clean(o.textContent).toLowerCase().startsWith(want));
      if (!match) {
        throw new Error(
          `No option "${value}". The options are: ${options.map((o) => clean(o.textContent, 60)).join(' | ')}`,
        );
      }
      el.value = match.value;
      match.selected = true;
      fire(el, 'input', 'change');
      return `Selected "${clean(match.textContent)}"`;
    }
    if (el.localName === 'input' && (el.type === 'checkbox' || el.type === 'radio')) {
      const on = value === true || /^(true|yes|on|checked|1)$/i.test(String(value));
      if (el.checked !== on) el.click();
      return el.checked === on
        ? `Now ${on ? 'checked' : 'unchecked'}`
        : `It did not change; it is ${el.checked ? 'checked' : 'unchecked'}. Click it instead.`;
    }
    if (el.localName === 'input' && el.type === 'file') {
      throw new Error('This is a file input. Use file_upload with this ref.');
    }
    if (el.localName === 'input' || el.localName === 'textarea') {
      setNative(el, String(value));
      fire(el, 'input', 'change');
      return `Set to "${clean(el.value)}"`;
    }
    if (el.isContentEditable) {
      getSelection().selectAllChildren(el);
      document.execCommand('insertText', false, String(value));
      return `Set to "${clean(el.innerText)}"`;
    }
    throw new Error(`${ref} is not a form field. Click it instead.`);
  }

  function upload(ref, files) {
    let el = byRef(ref);
    if (el.localName !== 'input' || el.type !== 'file') {
      el =
        el.control?.type === 'file'
          ? el.control
          : (el.querySelector('input[type=file]') ??
            el.closest('form, section, div')?.querySelector('input[type=file]'));
    }
    if (!el || el.type !== 'file') {
      throw new Error(
        `${ref} is not a file input. Find one with read_page filter "all", or click the upload button and call file_upload without a ref.`,
      );
    }
    const data = new DataTransfer();
    for (const f of files) {
      const bytes = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0));
      data.items.add(new File([bytes], f.name, { type: f.mime }));
    }
    el.files = data.files;
    fire(el, 'input', 'change');
    return `Attached ${files.map((f) => f.name).join(', ')}`;
  }

  /** Where an element is, in this frame's own viewport, after scrolling to it. */
  function locate(ref, scroll) {
    const el = byRef(ref);
    if (scroll) el.scrollIntoView({ block: 'center', inline: 'center' });
    const box = [...el.getClientRects()].find((r) => r.width > 0 && r.height > 0);
    if (!box) throw new Error(`${ref} takes no space on the page, so it can't be clicked.`);
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  }

  const CAPTCHA = /recaptcha|hcaptcha|challenges\.cloudflare\.com|arkoselabs|funcaptcha/i;

  /** Whether a click here would touch a CAPTCHA: those are the candidate's. */
  function captchaAt(x, y) {
    const el = document.elementFromPoint(x, y);
    const frame = el?.closest?.('iframe');
    return Boolean(
      (frame && (CAPTCHA.test(frame.src) || CAPTCHA.test(frame.title))) ||
      CAPTCHA.test(location.href),
    );
  }

  function focusedPassword() {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return el?.localName === 'input' && el.type === 'password';
  }

  // A frame can't ask Chrome where it sits in its parent, so it says hello to
  // the parent and the parent matches the sender to one of its iframes.
  addEventListener('message', (event) => {
    const id = event.data?.offerpathFrame;
    if (typeof id !== 'string') return;
    const frames = [];
    const visit = (el) => {
      if (el.localName === 'iframe' || el.localName === 'frame') frames.push(el);
      for (const child of childrenOf(el)) visit(child);
    };
    visit(document.documentElement);
    const frame = frames.find((f) => f.contentWindow === event.source);
    if (frame) frameRects.set(id, frame);
  });

  globalThis.__offerpath = {
    readPage,
    pageText,
    find,
    formInput,
    upload,
    locate,
    captchaAt,
    focusedPassword,
    hello: (id) => parent.postMessage({ offerpathFrame: id }, '*'),
    frameOffset: (id) => {
      const frame = frameRects.get(id);
      if (!frame) return null;
      const r = frame.getBoundingClientRect();
      return { x: r.left + frame.clientLeft, y: r.top + frame.clientTop };
    },
    // scrollIntoView stops at a frame from another site, so the parent has to
    // scroll a point inside that frame into view itself.
    bringPoint: (id, x, y) => {
      const frame = frameRects.get(id);
      if (!frame) return;
      const top = frame.getBoundingClientRect().top + frame.clientTop + y;
      if (top > 40 && top < innerHeight - 40) return;
      let box = frame.parentElement;
      while (
        box &&
        !(
          box.scrollHeight > box.clientHeight + 4 &&
          /auto|scroll/.test(getComputedStyle(box).overflowY)
        )
      ) {
        box = box.parentElement;
      }
      (box ?? globalThis).scrollBy({ top: top - innerHeight / 2, behavior: 'instant' });
    },
  };
}

/** Calls one of the tools above and returns its value or its error as data. */
export function callPageTool(name, args) {
  try {
    const tools = globalThis.__offerpath;
    if (!tools) return { error: 'The page is still loading. Try again.' };
    return { value: tools[name](...args) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
