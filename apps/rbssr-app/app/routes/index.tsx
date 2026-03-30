import { Link } from "react-bun-ssr/route";

export default function HomeRoute() {
  return (
    <>
      <header className="docs-hero">
        <p>Benchmark surface</p>
        <h1>Two tiny routes, one fair comparison.</h1>
        <p>
          The benchmark app exposes a first-class markdown page at <code>/content</code> and a
          loader-backed SSR page at <code>/data</code>.
        </p>
      </header>

      <section className="docs-content-body">
        <p>
          Open <Link to="/content">/content</Link> for the markdown route and{" "}
          <Link to="/data">/data</Link> for the local JSON loader route.
        </p>
      </section>
    </>
  );
}
