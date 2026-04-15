import path from "node:path";
import { ensureDir, readText, removePath, writeTextIfChanged } from "./fs-utils.ts";
import {
  parseMarkdownWithFrontmatter,
  parseTags,
} from "./markdown-utils.ts";

const ROOT = path.resolve(import.meta.dir, "..");

export interface BenchmarkFixturePaths {
  rootDir: string;
  fixturesDir: string;
  sharedContentFile: string;
  sharedDataFile: string;
  nextAppDir: string;
  next15AppDir: string;
  nextContentFile: string;
  nextDataFile: string;
  next15ContentFile: string;
  next15DataFile: string;
  rbssrAppDir: string;
  rbssrContentRouteFile: string;
  rbssrDataFile: string;
  resultsDir: string;
  latestJsonFile: string;
  latestMarkdownFile: string;
  historyJsonFile: string;
  historyMarkdownFile: string;
}

export interface BenchmarkFixtureMetadata {
  title: string;
  description: string;
  section: string;
  tags: string[];
  headingCount: number;
  codeBlockCount: number;
  itemCount: number;
  firstItemTitle: string;
  lastItemTitle: string;
}

export interface BenchmarkCatalogItem {
  id: string;
  title: string;
  category: string;
  owner: string;
  status: string;
  priority: string;
  score: number;
  summary: string;
}

export function getBenchmarkFixturePaths(rootDir = ROOT): BenchmarkFixturePaths {
  const fixturesDir = path.join(rootDir, "fixtures");
  const appsDir = path.join(rootDir, "apps");
  const nextAppDir = path.join(appsDir, "next-app");
  const next15AppDir = path.join(appsDir, "next15-app");
  const rbssrAppDir = path.join(appsDir, "rbssr-app");
  const resultsDir = path.join(rootDir, "results");

  return {
    rootDir,
    fixturesDir,
    sharedContentFile: path.join(fixturesDir, "content-benchmark.md"),
    sharedDataFile: path.join(fixturesDir, "data-benchmark.json"),
    nextAppDir,
    next15AppDir,
    nextContentFile: path.join(nextAppDir, "benchmark-content.mdx"),
    nextDataFile: path.join(nextAppDir, "benchmark-data.json"),
    next15ContentFile: path.join(next15AppDir, "benchmark-content.mdx"),
    next15DataFile: path.join(next15AppDir, "benchmark-data.json"),
    rbssrAppDir,
    rbssrContentRouteFile: path.join(rbssrAppDir, "app/routes/content.md"),
    rbssrDataFile: path.join(rbssrAppDir, "benchmark-data.json"),
    resultsDir,
    latestJsonFile: path.join(resultsDir, "rbssr-vs-next.latest.json"),
    latestMarkdownFile: path.join(resultsDir, "rbssr-vs-next.latest.md"),
    historyJsonFile: path.join(resultsDir, "rbssr-vs-next.history.json"),
    historyMarkdownFile: path.join(resultsDir, "rbssr-vs-next.history.md"),
  };
}

export async function readSharedBenchmarkFixtures(
  rootDir = ROOT,
): Promise<{ contentMarkdown: string; dataJson: string }> {
  const paths = getBenchmarkFixturePaths(rootDir);

  return {
    contentMarkdown: await readText(paths.sharedContentFile),
    dataJson: await readText(paths.sharedDataFile),
  };
}

export async function readBenchmarkFixtureMetadata(rootDir = ROOT): Promise<BenchmarkFixtureMetadata> {
  const { contentMarkdown, dataJson } = await readSharedBenchmarkFixtures(rootDir);
  const parsed = parseMarkdownWithFrontmatter(contentMarkdown);
  const items = JSON.parse(dataJson) as BenchmarkCatalogItem[];
  const renderedHtml = Bun.markdown.html(parsed.body);

  return {
    title: parsed.frontmatter.title ?? "Benchmark content route",
    description: parsed.frontmatter.description ?? "",
    section: parsed.frontmatter.section ?? "",
    tags: parseTags(parsed.frontmatter.tags),
    headingCount: renderedHtml.match(/<h[23]\b/gi)?.length ?? 0,
    codeBlockCount: renderedHtml.match(/<pre\b/gi)?.length ?? 0,
    itemCount: items.length,
    firstItemTitle: items[0]?.title ?? "",
    lastItemTitle: items.at(-1)?.title ?? "",
  };
}

export function renderNextBenchmarkMdx(contentMarkdown: string): string {
  const parsed = parseMarkdownWithFrontmatter(contentMarkdown);
  const tags = parseTags(parsed.frontmatter.tags);
  const metadata = {
    title: parsed.frontmatter.title ?? "Benchmark content route",
    description: parsed.frontmatter.description ?? "",
  };
  const benchmarkContentMeta = {
    section: parsed.frontmatter.section ?? "",
    tags,
  };

  return [
    `export const metadata = ${JSON.stringify(metadata, null, 2)};`,
    "",
    `export const benchmarkContentMeta = ${JSON.stringify(benchmarkContentMeta, null, 2)};`,
    "",
    parsed.body.trimStart(),
    "",
  ].join("\n");
}

export async function syncBenchmarkFixtures(rootDir = ROOT): Promise<void> {
  const paths = getBenchmarkFixturePaths(rootDir);
  const { contentMarkdown, dataJson } = await readSharedBenchmarkFixtures(rootDir);
  const nextContentMdx = renderNextBenchmarkMdx(contentMarkdown);
  const nextTargets = [
    {
      appDir: paths.nextAppDir,
      contentFile: paths.nextContentFile,
      dataFile: paths.nextDataFile,
    },
    {
      appDir: paths.next15AppDir,
      contentFile: paths.next15ContentFile,
      dataFile: paths.next15DataFile,
    },
  ];

  await Promise.all([
    ensureDir(path.dirname(paths.rbssrContentRouteFile)),
    ensureDir(path.dirname(paths.rbssrDataFile)),
    ...nextTargets.flatMap(target => [
      ensureDir(path.dirname(target.contentFile)),
      ensureDir(path.dirname(target.dataFile)),
    ]),
  ]);

  await Promise.all([
    ...nextTargets.map(target => removePath(path.join(target.appDir, "benchmark-content.md"))),
    writeTextIfChanged(paths.rbssrContentRouteFile, contentMarkdown),
    writeTextIfChanged(paths.rbssrDataFile, dataJson),
    ...nextTargets.flatMap(target => [
      writeTextIfChanged(target.contentFile, nextContentMdx),
      writeTextIfChanged(target.dataFile, dataJson),
    ]),
  ]);
}
