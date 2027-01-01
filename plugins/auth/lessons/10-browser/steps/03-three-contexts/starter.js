export function renderProfile({ name, website, bio }) {
  return `<!doctype html>
<html lang="en">
  <head><title>Profile</title></head>
  <body>
    <h1 title="${name}">${name}</h1>
    <p>${bio.replace(/<script>/g, '')}</p>
    <a href="${website}">Website</a>
    <script>
      window.profile = ${JSON.stringify({ name, website, bio })};
    </script>
  </body>
</html>`;
}
