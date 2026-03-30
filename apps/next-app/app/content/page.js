import BenchmarkContent, {
  benchmarkContentMeta,
  metadata as contentMetadata,
} from "../../benchmark-content.mdx";

export const metadata = contentMetadata;

export const dynamic = "force-dynamic";

export default function ContentPage() {
  const tags = benchmarkContentMeta.tags ?? [];

  return (
    <>
      <header className="docs-hero">
        {benchmarkContentMeta.section ? <p>{benchmarkContentMeta.section}</p> : null}
        <h1>{contentMetadata.title ?? "Benchmark content route"}</h1>
        {contentMetadata.description ? <p>{contentMetadata.description}</p> : null}
        {tags.length > 0 ? (
          <div>
            {tags.map(tag => (
              <span key={tag}>{tag}</span>
            ))}
          </div>
        ) : null}
      </header>

      <section className="docs-content-body">
        <BenchmarkContent />
      </section>
    </>
  );
}
