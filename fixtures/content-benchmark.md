---
title: Content Benchmark Fixture
description: A docs-like article used to compare rbssr first-class markdown routes against a Next.js App Router MDX page configured from the official guide.
section: Benchmark
tags: benchmark,markdown,ssr,nextjs,rbssr
---

This article exists for one reason: it gives the benchmark a content page that looks like something you would actually ship instead of a hollow hello-world response. The goal is not to create the most complicated document possible. The goal is to create a route that behaves like a real documentation page, with frontmatter, headings, lists, code blocks, and enough prose that the server has to do visible work. That makes the comparison easier to explain and harder to dismiss.

There is also a practical reason for this shape. In the current state of `react-bun-ssr`, first-class `.md` routes are one of the clearest places where the framework has a distinct product opinion. The markdown file is a route, not an add-on. The route participates in SSR, hydration, metadata, and route structure without introducing a separate MDX stack or a manual build step from the application author’s point of view. If a benchmark ignores that, it probably ignores one of the most interesting pieces of the framework.

## Why this benchmark exists

Benchmarks are useful when they answer a concrete question. They become noise when they collapse every framework into the same synthetic one-line route and pretend that nothing meaningful happens above the HTTP runtime. That is exactly the trap this fixture tries to avoid.

The question here is narrow and intentionally practical: what happens when two small SSR apps need to serve a content-heavy page and a local-data page in production, on the same machine, under the same load tool? That scope keeps the benchmark honest. It also lines up with the current strengths of `rbssr`, which already ships first-class markdown routes, Bun-first SSR, and straightforward loader-based data fetching.

This fixture is not trying to represent every feature that either framework supports. It does not try to evaluate image optimization, remote data caches, React Server Components streaming semantics beyond the page itself, or the long tail of ecosystem integrations. It just gives us one real content page and one real local-data page, then measures the production path.

## The route shapes

The benchmark deliberately uses two route types instead of one.

The first route is a docs-like markdown page. It is the more interesting benchmark because it highlights a product difference. In `rbssr`, the markdown file is the route. In Next.js, the closest fair comparison is an App Router page that imports the same content through the official `@next/mdx` setup. Those are not identical implementations, and that is the point. The benchmark is meant to compare the frameworks as they are reasonably used today, not after hand-optimizing them into the same abstraction.

The second route is a loader-backed page that reads a local JSON file and renders a non-trivial HTML list with summary cards. This route is intentionally simpler. It exercises request-time file reads, server rendering, and HTML generation without turning the whole benchmark into a raw API serialization test. That makes it a good secondary scenario, but not the headline one.

### Content route

The content route is meant to look like a page from a real docs site. It has frontmatter, multiple second- and third-level headings, and several fenced code blocks so the output is not just a few flat paragraphs. The document also includes enough prose to keep the rendered HTML large enough that tiny runtime fluctuations matter less than the actual rendering path.

In `rbssr`, the corresponding benchmark route is a first-class `.md` file that gets compiled into a wrapper module ahead of the request path. That means frontmatter parsing, markdown-to-HTML conversion, heading ID handling, and code-block highlighting happen before the warm requests being measured. The route still participates in SSR like any other page, but the markdown work is already part of the built route module.

In the Next.js benchmark app, the content route imports the same shared source as an MDX module using the official App Router `@next/mdx` guide. That keeps the comparison closer to Next.js's built-in content workflow instead of using a custom request-time markdown renderer.

```tsx
// rbssr content route
// app/routes/content.md
---
title: Content Benchmark Fixture
description: Benchmark markdown route.
section: Benchmark
tags: benchmark,markdown
---

## Real route, real content

The markdown file is itself the route.
```

### Data route

The data route keeps the benchmark grounded. It reads a local `data.json` file on every request, computes a few summary values, and renders a full list of items. That gives both apps a route where the dominant work is request-time file I/O plus regular server rendering, not markdown parsing.

The important thing about this route is that it is intentionally boring. A boring route is useful because it stops the benchmark from telling a single-story narrative. If `rbssr` only wins on markdown and looks ordinary on the local-data page, that is still a useful result. If it wins on both, that is also useful. Either way, the benchmark says something real.

```tsx
// rbssr data loader
import path from "node:path";

const filePath = path.join(process.cwd(), "benchmark-data.json");

export const loader = async () => {
  const items = await Bun.file(filePath).json();
  return { items };
};
```

## Fixture rules

A benchmark like this only stays useful if the fixture rules are visible and stable. Otherwise the write-up turns into a pile of hidden decisions.

The first rule is shared source material. The markdown article and the JSON dataset are canonical fixture files stored once, then synchronized into the two benchmark apps. That removes a whole class of accidental drift where one route silently picks up different content or a lighter dataset.

The second rule is comparable HTML depth. The apps do not need byte-for-byte identical markup, because they are not the same framework and should not be forced into the same internal structure. They do need to render the same overall information density: the same title and description, the same headings and code blocks for the content route, and the same number of items plus the same key fields for the data route.

The third rule is production-only measurement. Development mode is too noisy for a post like this because file watching, rebuild logic, and debugging overlays dominate the experience. The benchmark measures clean production builds and warm production requests only.

### Same content source

The shared source rule matters more than it first appears to matter. A tiny markdown document can make every framework look close because the content route is too small to show real differences. A much larger custom content stack can make the benchmark more about the author’s bespoke pipeline than about the frameworks.

This fixture tries to stay in the middle. The article is long enough to feel like a real docs page and structured enough to exercise headings and fenced code blocks, but not so exotic that it becomes a benchmark of edge-case markdown extensions. The JSON dataset follows the same principle. It is large enough to produce a meaningful HTML tree, but still easy to inspect.

```md
## Shared fixture rule

- one markdown source
- one JSON source
- synchronized into both apps
- verified before load is applied
```

Keeping the render weight roughly aligned matters just as much as keeping the content identical. The benchmark runner verifies the resulting pages instead of trusting the app code blindly. For the content route, it checks the expected heading count and the expected number of rendered code blocks. For the data route, it checks the number of rendered item cards and the presence of the first and last item titles from the shared dataset.

That is a small step, but it matters. It protects the benchmark from accidental shortcuts like a route silently dropping half the list or a markdown page rendering less structure than intended. If the verification fails, the run stops before any numbers are reported.

```ts
const headingCount = Array.from(html.matchAll(/<h[23]\b/g)).length;
const codeBlockCount = Array.from(html.matchAll(/<pre\b/g)).length;

if (headingCount !== expectedHeadings || codeBlockCount !== expectedCodeBlocks) {
  throw new Error("fixture output drifted");
}
```

## Markdown route details

The markdown route is where the benchmark becomes specific to `rbssr`.

The framework already treats `.md` files under `app/routes` as first-class pages. During the route build path, `rbssr` parses frontmatter, renders markdown through Bun, adds heading IDs, applies its lightweight code-block highlighting, and writes a generated wrapper module. The runtime then renders that wrapper like any other page route. That design is exactly why a content benchmark makes sense for the current state of the framework.

The comparison route in Next.js is still fair, but it is fair in a different way. The page imports the shared article through `@next/mdx`, following the official App Router guide and forcing dynamic rendering for the benchmark route. That is closer to Next.js's intended content path than the earlier `react-markdown` version, and it removes a chunk of custom request-time parsing work from the comparison.

The frontmatter block is intentionally simple. It provides a title, description, section label, and tags. Both apps render those fields into the same general page chrome so the benchmark does not collapse into “one app renders a shell and the other renders raw markdown.”

That is also why the route uses a short hero section before the main body. A docs-like page almost always has some visible framing above the article body. Measuring only the article fragment would miss that.

```yaml
title: Content Benchmark Fixture
description: A docs-like article used for a benchmark.
section: Benchmark
tags: benchmark,markdown,ssr
```

### Code fences and realistic structure

Seven code fences is not a magical number, but it is enough to make the content page feel like technical documentation instead of a prose essay. Code blocks tend to amplify the difference between precompiled content and request-time content rendering because they add more structure, more escaping, and more HTML to emit.

The article also alternates paragraphs, lists, headings, and code blocks on purpose. Real docs do not arrive as one uniform structure. They move between explanation, samples, and rules. The more the benchmark page looks like that, the easier it is to defend the benchmark in public.

## Data route details

The local-data route is the control scenario. It does not have the distinctive markdown-route story, but it still matters because it shows how the two apps behave when the work is “read a local file, prepare a summary, render HTML.”

The dataset is intentionally regular. Every item has the same fields, which makes the render shape predictable. The page then renders summary cards for total items, open items, shipped items, and high-priority items, followed by a full list view. That produces enough repeated markup to be meaningful without dragging in any external services.

### Request-time reads

Both apps read the local JSON file on every request for the benchmark route. In `rbssr`, that happens in the server companion loader. In Next.js, it happens in the App Router page itself. The point is not to build the fastest possible cached data route. The point is to benchmark the request-time path honestly.

The benchmark also avoids remote fetches and databases on purpose. Once the route starts depending on a network hop or a database driver, the framework differences get buried under system noise that is outside the scope of this post.

The list view is deliberately repetitive because repeated markup is normal in dashboards, catalogs, and admin surfaces. Each item renders a short metadata row, a title, and a short summary paragraph. That gives the page enough depth that it is more than a single `JSON.stringify` response, while still being easy to compare across frameworks.

## What warm serve measures

The runner warms each route before measuring it. That removes a lot of early jitter from just-in-time startup paths and keeps the comparison focused on warm production behavior. It still is not perfect, because local benchmarking never is, but it is much better than comparing a cold request on one app to a warm request on the other.

Each route is then benchmarked multiple times with the same concurrency and duration. The reported values use medians, not best runs. Medians are not glamorous, but they are much harder to game accidentally. They also make it easier to explain the results in a short blog post because one outlier run does not dominate the narrative.

```bash
bun run bench:run

# the runner:
# 1. syncs the shared fixtures
# 2. performs clean production builds
# 3. verifies route output
# 4. warms each route
# 5. records median build and warm-serve metrics
```

## Interpreting the numbers

If `rbssr` looks strong on the markdown route, that does not automatically mean it is “better than Next.js” in every meaningful sense. It means the current Bun-first markdown route design is a good fit for this specific content-heavy scenario. That is a useful conclusion, but it is smaller than a universal framework ranking.

If the local-data route is closer than the markdown route, that result is also useful. It would suggest that the clearest present-day advantage is in the first-class content path, not in every category of SSR work. That is the kind of nuance I would rather keep in the post than smooth over with a bigger claim.

The most defensible place for `rbssr` to look good today is the docs-like markdown page. The framework already has a first-class route model for `.md` files, a Bun-first markdown pipeline, and a build step that turns the content into a route module before warm requests start. A benchmark that shows that advantage is not a cheap trick. It is the benchmark surfacing a real design choice.

### What this does not prove

This fixture does not prove how either framework behaves at large application scale, under distributed production traffic, with aggressive caching layers, or with remote data stores. It also does not prove anything meaningful about image pipelines, edge runtimes, or the broader ecosystem around either project.

That limitation is not a weakness of the benchmark. It is the price of keeping the benchmark specific enough to be believable.
