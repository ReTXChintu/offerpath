// STATIC (classic model): no request data is used, so `next build`
// renders this page once. In production the time never changes.
export default function StaticPage() {
  return (
    <div>
      <h1>Static page</h1>
      <p data-testid="time">Rendered at: {new Date().toISOString()}</p>
    </div>
  );
}
