// Exercise 16 — DYNAMIC page.
// Right now this page uses no request data, so in production it would be STATIC (wrong!).
// TODO: make it dynamic by reading the request: show the user-agent header
// in <p data-testid="ua">.

export default function DynamicPage() {
  return (
    <div>
      <h1>Dynamic page</h1>
      <p data-testid="time">Rendered at: {new Date().toISOString()}</p>
    </div>
  );
}
