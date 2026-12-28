// Exercise 7: catch-all. /exercises/07-dynamic-routes/docs/a/b/c gives parts = ["a", "b", "c"]
// TODO: show the URL segments joined by " / " inside <p data-testid="parts">.

export default async function DocsPage({ params }: { params: Promise<{ parts: string[] }> }) {
  return (
    <div>
      <h1>Docs</h1>
      <p data-testid="parts">TODO</p>
    </div>
  );
}
