export default function HomePage() {
  return (
    <>
      <header className="docs-hero">
        <p>Benchmark surface</p>
        <h1>Two tiny routes, one fair comparison.</h1>
        <p>
          The benchmark app exposes a markdown page at <code>/content</code> and a local JSON SSR
          page at <code>/data</code>.
        </p>
      </header>

      <section className="docs-content-body">
        <p>
          Open <a href="/content">/content</a> for the markdown route and{" "}
          <a href="/data">/data</a> for the local JSON route.
        </p>
      </section>
    </>
  );
}
