import { useLoaderData } from "react-bun-ssr/route";
import { summarizeBenchmarkItems, type BenchmarkCatalogItem } from "./_benchmark-data";

interface DataRouteLoaderData {
  items: BenchmarkCatalogItem[];
  generatedAt: string;
}

export async function loader() {
  const { loadBenchmarkDataRouteState } = await import("../server/benchmark-data.server.ts");
  return loadBenchmarkDataRouteState();
}

export default function DataRoute() {
  const data = useLoaderData<DataRouteLoaderData>();
  const summary = summarizeBenchmarkItems(data.items);

  return (
    <>
      <header className="docs-hero">
        <p>Benchmark data route</p>
        <h1>Local JSON catalog</h1>
        <p>
          This route reads <code>benchmark-data.json</code> at request time and renders the same
          catalog shape used by the Next.js comparison page.
        </p>
      </header>

      <section className="docs-content-body">
        <div className="stat-grid">
          <section className="stat-card">
            <span>Total items</span>
            <strong>{summary.totalItems}</strong>
          </section>
          <section className="stat-card">
            <span>Open items</span>
            <strong>{summary.openItems}</strong>
          </section>
          <section className="stat-card">
            <span>Shipped items</span>
            <strong>{summary.shippedItems}</strong>
          </section>
          <section className="stat-card">
            <span>High priority</span>
            <strong>{summary.highPriorityItems}</strong>
          </section>
        </div>

        <p>
          Combined score: <strong>{summary.totalScore}</strong>. Generated at{" "}
          <time dateTime={data.generatedAt}>{data.generatedAt}</time>.
        </p>

        <ul className="item-list">
          {data.items.map(item => (
            <li key={item.id} className="item-card">
              <div className="meta-row">
                <span className="meta-pill">{item.category}</span>
                <span className="meta-pill">{item.status}</span>
                <span className="meta-pill">{item.priority}</span>
                <span className="meta-pill">Owner: {item.owner}</span>
                <span className="meta-pill">Score: {item.score}</span>
              </div>
              <h2>{item.title}</h2>
              <p>{item.summary}</p>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

export function head() {
  return <title>Data benchmark | rbssr</title>;
}
