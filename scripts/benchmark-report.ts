export type BenchmarkAppKey =
  | "rbssr"
  | "next15Node22"
  | "next15Node24"
  | "next15Bun"
  | "next16Node22"
  | "next16Node24"
  | "next16Bun";

export interface BenchmarkConfig {
  buildRuns: number;
  warmupRequests: number;
  benchmarkRuns: number;
  concurrency: number;
  durationSeconds: number;
}

export interface BenchmarkEnvironment {
  machine: string;
  platform: string;
  arch: string;
  bunVersion: string;
  node22Version: string;
  node24Version: string;
  rbssrVersion: string;
  next15Version: string;
  next15MdxVersion: string;
  next16Version: string;
  next16MdxVersion: string;
  autocannonVersion: string;
}

export interface RouteBenchmarkRun {
  requestsPerSecond: number;
  latencyAverageMs: number;
  latencyP95Ms: number;
}

export interface RawAppBenchmark {
  buildRunsMs: number[];
  routes: {
    content: RouteBenchmarkRun[];
    data: RouteBenchmarkRun[];
  };
}

export interface RouteBenchmarkSummary {
  runs: RouteBenchmarkRun[];
  medianRequestsPerSecond: number;
  medianLatencyAverageMs: number;
  medianLatencyP95Ms: number;
}

export interface AppBenchmarkSummary {
  buildRunsMs: number[];
  buildMedianMs: number;
  routes: {
    content: RouteBenchmarkSummary;
    data: RouteBenchmarkSummary;
  };
}

export interface BenchmarkAppMap<T> {
  rbssr: T;
  next15Node22: T;
  next15Node24: T;
  next15Bun: T;
  next16Node22: T;
  next16Node24: T;
  next16Bun: T;
}

export interface BenchmarkReport {
  generatedAt: string;
  config: BenchmarkConfig;
  environment: BenchmarkEnvironment;
  benchmarkedAppKeys: BenchmarkAppKey[];
  apps: BenchmarkAppMap<AppBenchmarkSummary>;
}

export interface BenchmarkHistoryRouteSummary {
  medianRequestsPerSecond: number;
  medianLatencyAverageMs: number;
  medianLatencyP95Ms: number;
}

export interface BenchmarkHistoryAppSummary {
  buildMedianMs: number;
  routes: {
    content: BenchmarkHistoryRouteSummary;
    data: BenchmarkHistoryRouteSummary;
  };
}

export interface BenchmarkHistoryEntry {
  generatedAt: string;
  config: BenchmarkConfig;
  environment: BenchmarkEnvironment;
  benchmarkedAppKeys: BenchmarkAppKey[];
  apps: BenchmarkAppMap<BenchmarkHistoryAppSummary>;
}

export interface BenchmarkHistory {
  entries: BenchmarkHistoryEntry[];
}

export const APP_ORDER: BenchmarkAppKey[] = [
  "rbssr",
  "next15Node22",
  "next15Node24",
  "next15Bun",
  "next16Node22",
  "next16Node24",
  "next16Bun",
];

export const APP_LABELS: Record<BenchmarkAppKey, string> = {
  rbssr: "rbssr",
  next15Node22: "Next.js 15 (Node 22)",
  next15Node24: "Next.js 15 (Node 24)",
  next15Bun: "Next.js 15 (Bun)",
  next16Node22: "Next.js 16 (Node 22)",
  next16Node24: "Next.js 16 (Node 24)",
  next16Bun: "Next.js 16 (Bun)",
};

export function median(values: number[]): number {
  if (values.length === 0) {
    throw new Error("Cannot compute median for an empty list.");
  }

  const sorted = [...values].sort((a, b) => a - b);
  const midpoint = Math.floor(sorted.length / 2);

  if (sorted.length % 2 === 0) {
    return (sorted[midpoint - 1]! + sorted[midpoint]!) / 2;
  }

  return sorted[midpoint]!;
}

export function summarizeRouteRuns(runs: RouteBenchmarkRun[]): RouteBenchmarkSummary {
  return {
    runs,
    medianRequestsPerSecond: median(runs.map(run => run.requestsPerSecond)),
    medianLatencyAverageMs: median(runs.map(run => run.latencyAverageMs)),
    medianLatencyP95Ms: median(runs.map(run => run.latencyP95Ms)),
  };
}

function summarizeApp(app: RawAppBenchmark): AppBenchmarkSummary {
  return {
    buildRunsMs: app.buildRunsMs,
    buildMedianMs: median(app.buildRunsMs),
    routes: {
      content: summarizeRouteRuns(app.routes.content),
      data: summarizeRouteRuns(app.routes.data),
    },
  };
}

export function createBenchmarkReport(options: {
  generatedAt: string;
  config: BenchmarkConfig;
  environment: BenchmarkEnvironment;
  raw: BenchmarkAppMap<RawAppBenchmark>;
  benchmarkedAppKeys?: BenchmarkAppKey[];
}): BenchmarkReport {
  return {
    generatedAt: options.generatedAt,
    config: options.config,
    environment: options.environment,
    benchmarkedAppKeys: options.benchmarkedAppKeys ?? APP_ORDER,
    apps: {
      rbssr: summarizeApp(options.raw.rbssr),
      next15Node22: summarizeApp(options.raw.next15Node22),
      next15Node24: summarizeApp(options.raw.next15Node24),
      next15Bun: summarizeApp(options.raw.next15Bun),
      next16Node22: summarizeApp(options.raw.next16Node22),
      next16Node24: summarizeApp(options.raw.next16Node24),
      next16Bun: summarizeApp(options.raw.next16Bun),
    },
  };
}

function summarizeRouteForHistory(route: RouteBenchmarkSummary): BenchmarkHistoryRouteSummary {
  return {
    medianRequestsPerSecond: route.medianRequestsPerSecond,
    medianLatencyAverageMs: route.medianLatencyAverageMs,
    medianLatencyP95Ms: route.medianLatencyP95Ms,
  };
}

function summarizeAppForHistory(app: AppBenchmarkSummary): BenchmarkHistoryAppSummary {
  return {
    buildMedianMs: app.buildMedianMs,
    routes: {
      content: summarizeRouteForHistory(app.routes.content),
      data: summarizeRouteForHistory(app.routes.data),
    },
  };
}

export function createBenchmarkHistoryEntry(report: BenchmarkReport): BenchmarkHistoryEntry {
  return {
    generatedAt: report.generatedAt,
    config: report.config,
    environment: report.environment,
    benchmarkedAppKeys: report.benchmarkedAppKeys ?? APP_ORDER,
    apps: {
      rbssr: summarizeAppForHistory(report.apps.rbssr),
      next15Node22: summarizeAppForHistory(report.apps.next15Node22),
      next15Node24: summarizeAppForHistory(report.apps.next15Node24),
      next15Bun: summarizeAppForHistory(report.apps.next15Bun),
      next16Node22: summarizeAppForHistory(report.apps.next16Node22),
      next16Node24: summarizeAppForHistory(report.apps.next16Node24),
      next16Bun: summarizeAppForHistory(report.apps.next16Bun),
    },
  };
}

export function appendBenchmarkHistoryEntry(
  history: BenchmarkHistory,
  report: BenchmarkReport,
): BenchmarkHistory {
  const entry = createBenchmarkHistoryEntry(report);
  const entries = history.entries.filter(item => item.generatedAt !== entry.generatedAt);
  entries.push(entry);
  entries.sort((left, right) => left.generatedAt.localeCompare(right.generatedAt));

  return { entries };
}

function formatSecondsFromMs(value: number): string {
  return (value / 1_000).toFixed(2);
}

function formatMetric(value: number): string {
  return value.toFixed(2);
}

function formatAppKeys(appKeys: BenchmarkAppKey[]): string {
  return appKeys.map(appKey => APP_LABELS[appKey]).join(", ");
}

function formatDelta(value: number, previousValue: number | undefined, lowerIsBetter = false): string {
  if (previousValue === undefined) {
    return "-";
  }

  const delta = value - previousValue;
  if (delta === 0) {
    return "0.00%";
  }

  const percentage = (delta / previousValue) * 100;
  const normalizedPercentage = lowerIsBetter ? percentage * -1 : percentage;
  const sign = normalizedPercentage > 0 ? "+" : "";
  return `${sign}${normalizedPercentage.toFixed(2)}%`;
}

function renderBuildTable(apps: BenchmarkAppMap<AppBenchmarkSummary>): string {
  const rows = APP_ORDER
    .map(appKey => `| ${APP_LABELS[appKey]} | ${formatSecondsFromMs(apps[appKey].buildMedianMs)} |`)
    .join("\n");

  return `## Build

| App | Median clean build (s) |
| --- | ---: |
${rows}
`;
}

function renderRouteTable(options: {
  title: string;
  apps: BenchmarkAppMap<AppBenchmarkSummary>;
  routeKey: keyof AppBenchmarkSummary["routes"];
}): string {
  const rows = APP_ORDER
    .map(appKey => {
      const route = options.apps[appKey].routes[options.routeKey];
      return `| ${APP_LABELS[appKey]} | ${formatMetric(route.medianRequestsPerSecond)} | ${formatMetric(route.medianLatencyAverageMs)} | ${formatMetric(route.medianLatencyP95Ms)} |`;
    })
    .join("\n");

  return `### ${options.title}

| App | req/s | avg latency (ms) | p95 latency (ms) |
| --- | ---: | ---: | ---: |
${rows}
`;
}

export function renderBenchmarkSummaryMarkdown(report: BenchmarkReport): string {
  const { environment, apps } = report;

  return `# rbssr vs Next.js benchmark summary

- Generated at: ${report.generatedAt}
- Machine: ${environment.machine}
- Platform: ${environment.platform} (${environment.arch})
- Versions: rbssr ${environment.rbssrVersion}, Next.js 15 ${environment.next15Version}, @next/mdx 15 ${environment.next15MdxVersion}, Next.js 16 ${environment.next16Version}, @next/mdx 16 ${environment.next16MdxVersion}, Bun ${environment.bunVersion}, Node 22 ${environment.node22Version}, Node 24 ${environment.node24Version}, autocannon ${environment.autocannonVersion}
- Config: ${report.config.buildRuns} clean builds per app, ${report.config.benchmarkRuns} warm benchmark runs per route, ${report.config.warmupRequests} warm-up requests per route, concurrency ${report.config.concurrency}, duration ${report.config.durationSeconds}s
- Rows benchmarked in this run: ${formatAppKeys(report.benchmarkedAppKeys ?? APP_ORDER)}

${renderBuildTable(apps)}

## Warm serve

${renderRouteTable({
  title: "/content",
  apps,
  routeKey: "content",
})}

${renderRouteTable({
  title: "/data",
  apps,
  routeKey: "data",
})}
`;
}

export function renderBenchmarkHistoryMarkdown(history: BenchmarkHistory): string {
  const rows = history.entries.flatMap((entry, entryIndex) => {
    const previousEntry = history.entries[entryIndex - 1];

    return APP_ORDER.map(appKey => {
      const app = entry.apps[appKey];
      const previousApp = previousEntry?.apps[appKey];
      const wasBenchmarked = entry.benchmarkedAppKeys.includes(appKey) ? "yes" : "preserved";

      return [
        entry.generatedAt,
        wasBenchmarked,
        entry.environment.bunVersion,
        entry.environment.node22Version,
        entry.environment.node24Version,
        APP_LABELS[appKey],
        formatSecondsFromMs(app.buildMedianMs),
        formatDelta(app.buildMedianMs, previousApp?.buildMedianMs, true),
        formatMetric(app.routes.content.medianRequestsPerSecond),
        formatDelta(
          app.routes.content.medianRequestsPerSecond,
          previousApp?.routes.content.medianRequestsPerSecond,
        ),
        formatMetric(app.routes.data.medianRequestsPerSecond),
        formatDelta(
          app.routes.data.medianRequestsPerSecond,
          previousApp?.routes.data.medianRequestsPerSecond,
        ),
      ].join(" | ");
    });
  }).map(row => `| ${row} |`).join("\n");

  return `# rbssr vs Next.js benchmark history

This file tracks compact benchmark medians over time. Delta columns compare each row to the previous benchmark snapshot for the same app; positive deltas are better.

| Generated at | Benchmarked | Bun | Node 22 | Node 24 | App | Build (s) | Build delta | /content req/s | /content delta | /data req/s | /data delta |
| --- | --- | --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
${rows}
`;
}
