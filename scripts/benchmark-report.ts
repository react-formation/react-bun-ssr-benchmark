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
  nodeVersion: string;
  rbssrVersion: string;
  nextVersion: string;
  nextMdxVersion: string;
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

export interface BenchmarkReport {
  generatedAt: string;
  config: BenchmarkConfig;
  environment: BenchmarkEnvironment;
  apps: {
    rbssr: AppBenchmarkSummary;
    nextNode: AppBenchmarkSummary;
    nextBun: AppBenchmarkSummary;
  };
}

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

export function createBenchmarkReport(options: {
  generatedAt: string;
  config: BenchmarkConfig;
  environment: BenchmarkEnvironment;
  raw: {
    rbssr: RawAppBenchmark;
    nextNode: RawAppBenchmark;
    nextBun: RawAppBenchmark;
  };
}): BenchmarkReport {
  return {
    generatedAt: options.generatedAt,
    config: options.config,
    environment: options.environment,
    apps: {
      rbssr: {
        buildRunsMs: options.raw.rbssr.buildRunsMs,
        buildMedianMs: median(options.raw.rbssr.buildRunsMs),
        routes: {
          content: summarizeRouteRuns(options.raw.rbssr.routes.content),
          data: summarizeRouteRuns(options.raw.rbssr.routes.data),
        },
      },
      nextNode: {
        buildRunsMs: options.raw.nextNode.buildRunsMs,
        buildMedianMs: median(options.raw.nextNode.buildRunsMs),
        routes: {
          content: summarizeRouteRuns(options.raw.nextNode.routes.content),
          data: summarizeRouteRuns(options.raw.nextNode.routes.data),
        },
      },
      nextBun: {
        buildRunsMs: options.raw.nextBun.buildRunsMs,
        buildMedianMs: median(options.raw.nextBun.buildRunsMs),
        routes: {
          content: summarizeRouteRuns(options.raw.nextBun.routes.content),
          data: summarizeRouteRuns(options.raw.nextBun.routes.data),
        },
      },
    },
  };
}

function formatSecondsFromMs(value: number): string {
  return (value / 1_000).toFixed(2);
}

function formatMetric(value: number): string {
  return value.toFixed(2);
}

function renderRouteTable(options: {
  title: string;
  rbssr: RouteBenchmarkSummary;
  nextNode: RouteBenchmarkSummary;
  nextBun: RouteBenchmarkSummary;
}): string {
  return `### ${options.title}

| App | req/s | avg latency (ms) | p95 latency (ms) |
| --- | ---: | ---: | ---: |
| rbssr | ${formatMetric(options.rbssr.medianRequestsPerSecond)} | ${formatMetric(options.rbssr.medianLatencyAverageMs)} | ${formatMetric(options.rbssr.medianLatencyP95Ms)} |
| Next.js (Node) | ${formatMetric(options.nextNode.medianRequestsPerSecond)} | ${formatMetric(options.nextNode.medianLatencyAverageMs)} | ${formatMetric(options.nextNode.medianLatencyP95Ms)} |
| Next.js (Bun) | ${formatMetric(options.nextBun.medianRequestsPerSecond)} | ${formatMetric(options.nextBun.medianLatencyAverageMs)} | ${formatMetric(options.nextBun.medianLatencyP95Ms)} |
`;
}

export function renderBenchmarkSummaryMarkdown(report: BenchmarkReport): string {
  const { environment, apps } = report;

  return `# rbssr vs Next.js benchmark summary

- Generated at: ${report.generatedAt}
- Machine: ${environment.machine}
- Platform: ${environment.platform} (${environment.arch})
- Versions: rbssr ${environment.rbssrVersion}, Next.js ${environment.nextVersion}, @next/mdx ${environment.nextMdxVersion}, Bun ${environment.bunVersion}, Node ${environment.nodeVersion}, autocannon ${environment.autocannonVersion}
- Config: ${report.config.buildRuns} clean builds per app, ${report.config.benchmarkRuns} warm benchmark runs per route, ${report.config.warmupRequests} warm-up requests per route, concurrency ${report.config.concurrency}, duration ${report.config.durationSeconds}s

## Build

| App | Median clean build (s) |
| --- | ---: |
| rbssr | ${formatSecondsFromMs(apps.rbssr.buildMedianMs)} |
| Next.js (Node) | ${formatSecondsFromMs(apps.nextNode.buildMedianMs)} |
| Next.js (Bun) | ${formatSecondsFromMs(apps.nextBun.buildMedianMs)} |

## Warm serve

${renderRouteTable({
  title: "/content",
  rbssr: apps.rbssr.routes.content,
  nextNode: apps.nextNode.routes.content,
  nextBun: apps.nextBun.routes.content,
})}

${renderRouteTable({
  title: "/data",
  rbssr: apps.rbssr.routes.data,
  nextNode: apps.nextNode.routes.data,
  nextBun: apps.nextBun.routes.data,
})}
`;
}
