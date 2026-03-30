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
  apps: BenchmarkAppMap<AppBenchmarkSummary>;
}

const APP_ORDER: BenchmarkAppKey[] = [
  "rbssr",
  "next15Node22",
  "next15Node24",
  "next15Bun",
  "next16Node22",
  "next16Node24",
  "next16Bun",
];

const APP_LABELS: Record<BenchmarkAppKey, string> = {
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
}): BenchmarkReport {
  return {
    generatedAt: options.generatedAt,
    config: options.config,
    environment: options.environment,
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

function formatSecondsFromMs(value: number): string {
  return (value / 1_000).toFixed(2);
}

function formatMetric(value: number): string {
  return value.toFixed(2);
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
