const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (text) => text.replace(/[&<>"']/g, (c) => ENTITIES[c]);

/** The address in its normal form, or null when we don't link there. */
function safeUrl(address, allowedHosts) {
  if (!URL.canParse(address)) return null;
  const url = new URL(address);
  return url.protocol === 'https:' && allowedHosts.includes(url.host) ? url.href : null;
}

export function renderAnswer(text, { allowedHosts }) {
  let html = '';
  let end = 0;
  for (const match of text.matchAll(/(!?)\[([^\]]*)\]\(([^)]*)\)/g)) {
    const [all, image, label, address] = match;
    const url = image ? null : safeUrl(address, allowedHosts);
    html += escape(text.slice(end, match.index));
    html += url ? `<a href="${escape(url)}" rel="noopener noreferrer">${escape(label)}</a>` : escape(label);
    end = match.index + all.length;
  }
  return html + escape(text.slice(end));
}
