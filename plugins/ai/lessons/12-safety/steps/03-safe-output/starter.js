export function renderAnswer(text, { allowedHosts }) {
  return text
    .replace(/!\[([^\]]*)\]\(([^)]*)\)/g, '<img alt="$1" src="$2">')
    .replace(/\[([^\]]*)\]\(([^)]*)\)/g, (_, label, url) =>
      allowedHosts.some((host) => url.startsWith(`https://${host}`)) ? `<a href="${url}">${label}</a>` : label,
    );
}
