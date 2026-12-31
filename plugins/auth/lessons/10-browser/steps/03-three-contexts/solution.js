const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => ENTITIES[c]);

function safeLink(address) {
  try {
    const url = new URL(address);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '#';
  } catch {
    return '#';
  }
}

// Still the same JSON, but nothing in it looks like a tag.
const jsonForScript = (value) => JSON.stringify(value).replace(/</g, '\\u003c');

export function renderProfile({ name, website, bio }) {
  return `<!doctype html>
<html lang="en">
  <head><title>Profile</title></head>
  <body>
    <h1 title="${escapeHtml(name)}">${escapeHtml(name)}</h1>
    <p>${escapeHtml(bio)}</p>
    <a href="${escapeHtml(safeLink(website))}">Website</a>
    <script>
      window.profile = ${jsonForScript({ name, website, bio })};
    </script>
  </body>
</html>`;
}
