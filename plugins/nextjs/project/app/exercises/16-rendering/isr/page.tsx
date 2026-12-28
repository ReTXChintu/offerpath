// Exercise 16 — ISR page.
// TODO: keep it static, but rebuild it in the background at most every 30 seconds (ISR).

export default function IsrPage() {
  return (
    <div>
      <h1>ISR page</h1>
      <p data-testid="time">Rendered at: {new Date().toISOString()}</p>
    </div>
  );
}
