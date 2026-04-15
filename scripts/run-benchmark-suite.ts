import path from "node:path";
import { existsSync, readdirSync } from "node:fs";
import autocannon from "autocannon";
import hdr from "hdr-histogram-js";
import {
  ensureDir,
  readText,
  removePath,
  writeText,
} from "./fs-utils.ts";
import {
  getBenchmarkFixturePaths,
  readBenchmarkFixtureMetadata,
  syncBenchmarkFixtures,
} from "./benchmark-fixtures.ts";
import {
  appendBenchmarkHistoryEntry,
  createBenchmarkReport,
  renderBenchmarkHistoryMarkdown,
  renderBenchmarkSummaryMarkdown,
  type BenchmarkAppKey,
  type BenchmarkAppMap,
  type BenchmarkConfig,
  type BenchmarkEnvironment,
  type BenchmarkHistory,
  type BenchmarkReport,
  type RawAppBenchmark,
  type RouteBenchmarkRun,
} from "./benchmark-report.ts";

const ROOT = path.resolve(import.meta.dir, "..");
const BENCHMARK_CONFIG: BenchmarkConfig = {
  buildRuns: Number(process.env.BENCH_BUILD_RUNS ?? "4"),
  warmupRequests: Number(process.env.BENCH_WARMUP_REQUESTS ?? "200"),
  benchmarkRuns: Number(process.env.BENCH_BENCHMARK_RUNS ?? "5"),
  concurrency: Number(process.env.BENCH_CONCURRENCY ?? "100"),
  durationSeconds: Number(process.env.BENCH_DURATION_SECONDS ?? "30"),
};
const REQUEST_HEADERS = {
  "accept-encoding": "identity",
} as const;
const FETCH_TIMEOUT_MS = 10_000;
const BENCHMARK_APP_KEYS: BenchmarkAppKey[] = [
  "rbssr",
  "next15Node22",
  "next15Node24",
  "next15Bun",
  "next16Node22",
  "next16Node24",
  "next16Bun",
];
const BENCHMARK_APP_ALIASES: Record<string, BenchmarkAppKey[]> = {
  all: BENCHMARK_APP_KEYS,
  bun: ["rbssr", "next15Bun", "next16Bun"],
  node: ["next15Node22", "next15Node24", "next16Node22", "next16Node24"],
};
const NODE_BACKED_APP_KEYS = new Set<BenchmarkAppKey>([
  "next15Node22",
  "next15Node24",
  "next16Node22",
  "next16Node24",
]);

hdr.initWebAssemblySync();

interface StartedServer {
  process: Bun.Subprocess;
  stdoutPromise: Promise<string>;
  stderrPromise: Promise<string>;
  name: string;
  port: number;
}

type SupportedNodeMajor = 22 | 24;

interface NodeRuntime {
  major: SupportedNodeMajor;
  binaryPath: string;
  version: string;
}

function inheritedEnv(extra: Record<string, string> = {}): Record<string, string> {
  return {
    ...process.env,
    PATH: `${process.env.HOME ?? ""}/.bun/bin:${process.env.PATH ?? ""}`,
    NEXT_TELEMETRY_DISABLED: "1",
    CI: "1",
    ...extra,
  };
}

function parseBenchmarkAppKeys(value: string | undefined): Set<BenchmarkAppKey> {
  if (!value) {
    return new Set(BENCHMARK_APP_KEYS);
  }

  const requestedAppKeys = new Set<BenchmarkAppKey>();
  const entries = value
    .split(",")
    .map(entry => entry.trim())
    .filter(Boolean);

  for (const entry of entries) {
    const alias = BENCHMARK_APP_ALIASES[entry];
    if (alias) {
      alias.forEach(appKey => requestedAppKeys.add(appKey));
      continue;
    }

    if (BENCHMARK_APP_KEYS.includes(entry as BenchmarkAppKey)) {
      requestedAppKeys.add(entry as BenchmarkAppKey);
      continue;
    }

    throw new Error(
      `Unknown BENCH_APP_KEYS entry "${entry}". Use one of: ${[
        ...Object.keys(BENCHMARK_APP_ALIASES),
        ...BENCHMARK_APP_KEYS,
      ].join(", ")}.`,
    );
  }

  if (requestedAppKeys.size === 0) {
    throw new Error("BENCH_APP_KEYS did not select any benchmark apps.");
  }

  return requestedAppKeys;
}

function isFullBenchmarkSelection(appKeys: Set<BenchmarkAppKey>): boolean {
  return BENCHMARK_APP_KEYS.every(appKey => appKeys.has(appKey));
}

function needsNodeRuntimes(appKeys: Set<BenchmarkAppKey>): boolean {
  return BENCHMARK_APP_KEYS.some(appKey => appKeys.has(appKey) && NODE_BACKED_APP_KEYS.has(appKey));
}

function parseNodeVersionDirectoryName(value: string): [number, number, number] | null {
  const match = /^v(\d+)\.(\d+)\.(\d+)$/.exec(value);
  if (!match) {
    return null;
  }

  return [
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
  ];
}

function compareNodeVersionDirectoryNamesDesc(left: string, right: string): number {
  const leftParts = parseNodeVersionDirectoryName(left);
  const rightParts = parseNodeVersionDirectoryName(right);

  if (!leftParts || !rightParts) {
    return right.localeCompare(left);
  }

  for (let index = 0; index < leftParts.length; index += 1) {
    const difference = rightParts[index]! - leftParts[index]!;
    if (difference !== 0) {
      return difference;
    }
  }

  return 0;
}

function readNodeRuntimeVersion(nodeBinaryPath: string): string {
  const result = Bun.spawnSync({
    cmd: [nodeBinaryPath, "--version"],
    stdout: "pipe",
    stderr: "pipe",
  });

  if (result.exitCode !== 0) {
    throw commandFailure([nodeBinaryPath, "--version"], result.stderr, result.stdout);
  }

  return new TextDecoder().decode(result.stdout).trim();
}

function resolveNodeBinaryPath(major: SupportedNodeMajor): string {
  const envVar = `BENCH_NODE${major}_BIN`;
  const explicitPath = process.env[envVar];

  if (explicitPath) {
    if (!existsSync(explicitPath)) {
      throw new Error(`${envVar} points to a missing file: ${explicitPath}`);
    }

    return explicitPath;
  }

  const homeDir = process.env.HOME;
  const nodeVersionsDir = homeDir
    ? path.join(homeDir, ".nvm", "versions", "node")
    : "";

  if (nodeVersionsDir && existsSync(nodeVersionsDir)) {
    const matchingVersionDir = readdirSync(nodeVersionsDir)
      .filter(versionDir => parseNodeVersionDirectoryName(versionDir)?.[0] === major)
      .sort(compareNodeVersionDirectoryNamesDesc)
      .at(0);

    if (matchingVersionDir) {
      return path.join(nodeVersionsDir, matchingVersionDir, "bin", "node");
    }
  }

  throw new Error(
    `Unable to find Node ${major}. Install it under ~/.nvm/versions/node or set ${envVar}.`,
  );
}

function resolveNodeRuntime(major: SupportedNodeMajor): NodeRuntime {
  const binaryPath = resolveNodeBinaryPath(major);
  const version = readNodeRuntimeVersion(binaryPath);

  if (!version.startsWith(`v${major}.`)) {
    throw new Error(`Expected ${binaryPath} to be Node ${major}, but it reported ${version}.`);
  }

  return {
    major,
    binaryPath,
    version,
  };
}

function buildNodeRuntimeEnv(nodeRuntime: NodeRuntime): Record<string, string> {
  return {
    PATH: `${path.dirname(nodeRuntime.binaryPath)}:${process.env.HOME ?? ""}/.bun/bin:${process.env.PATH ?? ""}`,
  };
}

function commandFailure(command: string[], stderr: Uint8Array, stdout: Uint8Array): Error {
  const stderrText = new TextDecoder().decode(stderr).trim();
  const stdoutText = new TextDecoder().decode(stdout).trim();
  const details = stderrText || stdoutText || "unknown failure";
  return new Error(`${command.join(" ")} failed: ${details}`);
}

function killPids(pids: number[], signal?: "-9"): void {
  for (const pid of pids) {
    const command = signal ? ["kill", signal, String(pid)] : ["kill", String(pid)];
    const result = Bun.spawnSync({
      cmd: command,
      stdout: "pipe",
      stderr: "pipe",
    });

    if (result.exitCode === 0) {
      continue;
    }

    const stderrText = new TextDecoder().decode(result.stderr);
    if (stderrText.includes("No such process")) {
      continue;
    }

    throw commandFailure(command, result.stderr, result.stdout);
  }
}

function readListeningPids(port: number): number[] {
  const result = Bun.spawnSync({
    cmd: ["lsof", "-t", "-nP", `-iTCP:${port}`, "-sTCP:LISTEN"],
    stdout: "pipe",
    stderr: "pipe",
  });

  if (result.exitCode !== 0) {
    return [];
  }

  return new TextDecoder()
    .decode(result.stdout)
    .split(/\s+/)
    .map(value => Number(value.trim()))
    .filter(pid => Number.isInteger(pid) && pid > 0);
}

async function runBuild(command: string[], cwd: string, env?: Record<string, string>): Promise<number> {
  const startedAt = performance.now();
  const result = Bun.spawnSync({
    cmd: command,
    cwd,
    stdout: "pipe",
    stderr: "pipe",
    env: inheritedEnv(env),
  });

  if (result.exitCode !== 0) {
    throw commandFailure(command, result.stderr, result.stdout);
  }

  return performance.now() - startedAt;
}

async function runBuildSeries(options: {
  appDir: string;
  buildCommand: string[];
  cleanPaths: string[];
  env?: Record<string, string>;
}): Promise<number[]> {
  const durations: number[] = [];

  for (let index = 0; index < BENCHMARK_CONFIG.buildRuns; index += 1) {
    console.log(`[bench] build ${index + 1}/${BENCHMARK_CONFIG.buildRuns} in ${options.appDir}`);
    await Promise.all(options.cleanPaths.map(target => removePath(path.join(options.appDir, target))));
    durations.push(await runBuild(options.buildCommand, options.appDir, options.env));
  }

  return durations;
}

async function sleep(ms: number): Promise<void> {
  await new Promise(resolve => setTimeout(resolve, ms));
}

async function withTimeout<T>(promise: Promise<T>, label: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<T> {
  let timeoutId = 0 as unknown as ReturnType<typeof setTimeout>;

  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(new Error(`${label} timed out after ${timeoutMs}ms.`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timeoutId);
  }
}

async function startServer(options: {
  name: string;
  command: string[];
  cwd: string;
  readyUrl: string;
  port: number;
  env?: Record<string, string>;
}): Promise<StartedServer> {
  const processRef = Bun.spawn({
    cmd: options.command,
    cwd: options.cwd,
    stdout: "pipe",
    stderr: "pipe",
    env: inheritedEnv(options.env),
  });

  const started: StartedServer = {
    process: processRef,
    stdoutPromise: processRef.stdout ? new Response(processRef.stdout).text() : Promise.resolve(""),
    stderrPromise: processRef.stderr ? new Response(processRef.stderr).text() : Promise.resolve(""),
    name: options.name,
    port: options.port,
  };

  const deadline = Date.now() + 30_000;

  while (Date.now() < deadline) {
    const exitCode = await Promise.race([
      started.process.exited,
      sleep(250).then(() => null),
    ]);

    if (typeof exitCode === "number") {
      const [stdoutText, stderrText] = await Promise.all([started.stdoutPromise, started.stderrPromise]);
      throw new Error(
        `${options.name} exited before becoming ready (code ${exitCode}).\nstdout:\n${stdoutText}\nstderr:\n${stderrText}`,
      );
    }

    try {
      const response = await withTimeout(fetch(options.readyUrl, {
        headers: REQUEST_HEADERS,
      }), `ready check for ${options.readyUrl}`);
      if (response.ok) {
        return started;
      }
    } catch {
      // Keep polling until the deadline.
    }
  }

  started.process.kill();
  const [stdoutText, stderrText] = await Promise.all([started.stdoutPromise, started.stderrPromise]);
  throw new Error(
    `${options.name} did not become ready in time.\nstdout:\n${stdoutText}\nstderr:\n${stderrText}`,
  );
}

async function stopServer(server: StartedServer): Promise<void> {
  console.log(`[bench] stopping ${server.name} (pid ${server.process.pid})`);
  killPids([server.process.pid]);

  const shutdownDeadline = Date.now() + 3_000;
  while (Date.now() < shutdownDeadline) {
    if (readListeningPids(server.port).length === 0) {
      console.log(`[bench] stopped ${server.name}`);
      return;
    }
    await sleep(250);
  }

  console.log(`[bench] force stopping ${server.name} on port ${server.port}`);
  const forcePids = new Set([server.process.pid, ...readListeningPids(server.port)]);
  killPids(Array.from(forcePids), "-9");

  const forceDeadline = Date.now() + 3_000;
  while (Date.now() < forceDeadline) {
    if (readListeningPids(server.port).length === 0) {
      console.log(`[bench] stopped ${server.name}`);
      return;
    }
    await sleep(250);
  }

  throw new Error(`${server.name} left port ${server.port} open after shutdown.`);
}

async function verifyResponse(url: string): Promise<string> {
  console.log(`[bench] verify ${url}`);
  const statusMarker = "__RBSSR_STATUS__";
  const command = [
    "curl",
    "-sS",
    "--max-time",
    String(FETCH_TIMEOUT_MS / 1_000),
    "-H",
    "accept-encoding: identity",
    "-w",
    `\n${statusMarker}%{http_code}`,
    url,
  ];
  const result = Bun.spawnSync({
    cmd: command,
    stdout: "pipe",
    stderr: "pipe",
  });

  if (result.exitCode !== 0) {
    throw commandFailure(command, result.stderr, result.stdout);
  }

  const output = new TextDecoder().decode(result.stdout);
  const markerIndex = output.lastIndexOf(`\n${statusMarker}`);
  if (markerIndex < 0) {
    throw new Error(`Missing curl status marker for ${url}.`);
  }

  const status = output.slice(markerIndex + 1 + statusMarker.length).trim();
  if (status !== "200") {
    throw new Error(`Expected ${url} to return 200 but received ${status}.`);
  }

  console.log(`[bench] verify status ${status} ${url}`);
  return output.slice(0, markerIndex);
}

function countMatches(source: string, pattern: RegExp): number {
  return source.match(pattern)?.length ?? 0;
}

async function verifyRoutes(options: {
  contentUrl: string;
  dataUrl: string;
}): Promise<void> {
  const metadata = await readBenchmarkFixtureMetadata(ROOT);
  const contentHtml = await verifyResponse(options.contentUrl);
  console.log(`[bench] content bytes ${contentHtml.length}`);
  const dataHtml = await verifyResponse(options.dataUrl);
  console.log(`[bench] data bytes ${dataHtml.length}`);

  const headingCount = countMatches(contentHtml, /<h[23]\b/gi);
  console.log(`[bench] content headings ${headingCount}`);
  if (headingCount !== metadata.headingCount) {
    throw new Error(`Expected ${metadata.headingCount} content headings but found ${headingCount}.`);
  }

  const codeBlockCount = countMatches(contentHtml, /<pre\b/gi);
  console.log(`[bench] content code blocks ${codeBlockCount}`);
  if (codeBlockCount !== metadata.codeBlockCount) {
    throw new Error(`Expected ${metadata.codeBlockCount} code blocks but found ${codeBlockCount}.`);
  }

  const itemCardCount = countMatches(dataHtml, /class="item-card"/g);
  console.log(`[bench] item cards ${itemCardCount}`);
  if (itemCardCount !== metadata.itemCount) {
    throw new Error(`Expected ${metadata.itemCount} item cards but found ${itemCardCount}.`);
  }

  if (!dataHtml.includes(metadata.firstItemTitle) || !dataHtml.includes(metadata.lastItemTitle)) {
    throw new Error("Expected data route to include the first and last benchmark item titles.");
  }
}

async function warmRoute(url: string): Promise<void> {
  console.log(`[bench] warm ${url} (${BENCHMARK_CONFIG.warmupRequests} requests)`);
  const shellCommand = `count=0
while [ "$count" -lt "${BENCHMARK_CONFIG.warmupRequests}" ]; do
  curl -sS --max-time ${FETCH_TIMEOUT_MS / 1_000} -H 'accept-encoding: identity' '${url}' >/dev/null || exit 1
  count=$((count + 1))
done`;
  const result = Bun.spawnSync({
    cmd: ["/bin/sh", "-lc", shellCommand],
    stdout: "pipe",
    stderr: "pipe",
  });

  if (result.exitCode !== 0) {
    throw commandFailure(["/bin/sh", "-lc", shellCommand], result.stderr, result.stdout);
  }
}

async function runAutocannon(url: string): Promise<RouteBenchmarkRun> {
  console.log(`[bench] autocannon ${url} (${BENCHMARK_CONFIG.durationSeconds}s @ c=${BENCHMARK_CONFIG.concurrency})`);
  const rawResult = await autocannon({
    url,
    connections: BENCHMARK_CONFIG.concurrency,
    duration: BENCHMARK_CONFIG.durationSeconds,
    headers: REQUEST_HEADERS,
    renderProgressBar: false,
    renderResultsTable: false,
    skipAggregateResult: true,
  }) as {
    latencies: string;
    totalCompletedRequests: number;
    duration: number;
  };
  console.log(`[bench] autocannon completed ${url}`);

  const latencyHistogram = hdr.decodeFromCompressedBase64(rawResult.latencies);
  const requestsPerSecond = Number(rawResult.totalCompletedRequests / rawResult.duration);
  const latencyAverageMs = Number(
    typeof latencyHistogram.getMean === "function"
      ? latencyHistogram.getMean()
      : latencyHistogram.mean,
  );
  const latencyP95Ms = latencyHistogram.getValueAtPercentile(95);
  latencyHistogram.destroy?.();
  console.log(`[bench] autocannon decoded histogram ${url}`);

  if (!Number.isFinite(requestsPerSecond) || !Number.isFinite(latencyAverageMs) || !Number.isFinite(latencyP95Ms)) {
    throw new Error(`Unexpected autocannon result payload for ${url}.`);
  }

  return {
    requestsPerSecond,
    latencyAverageMs,
    latencyP95Ms,
  };
}

async function runRouteBenchmarks(baseUrl: string): Promise<RawAppBenchmark["routes"]> {
  const routes = {
    content: `${baseUrl}/content`,
    data: `${baseUrl}/data`,
  } as const;

  await verifyRoutes({
    contentUrl: routes.content,
    dataUrl: routes.data,
  });
  console.log(`[bench] verified ${baseUrl}`);

  await warmRoute(routes.content);
  await warmRoute(routes.data);

  const contentRuns: RouteBenchmarkRun[] = [];
  const dataRuns: RouteBenchmarkRun[] = [];

  for (let index = 0; index < BENCHMARK_CONFIG.benchmarkRuns; index += 1) {
    console.log(`[bench] /content run ${index + 1}/${BENCHMARK_CONFIG.benchmarkRuns}`);
    contentRuns.push(await runAutocannon(routes.content));
  }

  for (let index = 0; index < BENCHMARK_CONFIG.benchmarkRuns; index += 1) {
    console.log(`[bench] /data run ${index + 1}/${BENCHMARK_CONFIG.benchmarkRuns}`);
    dataRuns.push(await runAutocannon(routes.data));
  }

  return {
    content: contentRuns,
    data: dataRuns,
  };
}

async function readPackageVersion(packageJsonPath: string): Promise<string> {
  const manifest = JSON.parse(await readText(packageJsonPath)) as { version?: string };
  return manifest.version ?? "unknown";
}

async function readInstalledPackageVersion(candidates: string[]): Promise<string> {
  for (const candidate of candidates) {
    try {
      return await readPackageVersion(candidate);
    } catch {
      // Try the next installed location.
    }
  }

  return "unknown";
}

async function readPreviousReport(reportPath: string): Promise<BenchmarkReport | null> {
  try {
    return JSON.parse(await readText(reportPath)) as BenchmarkReport;
  } catch (error) {
    if (
      error instanceof Error
      && (
        error.message.includes("No such file")
        || error.message.includes("ENOENT")
      )
    ) {
      return null;
    }

    throw error;
  }
}

async function readPreviousHistory(historyPath: string): Promise<BenchmarkHistory> {
  try {
    return JSON.parse(await readText(historyPath)) as BenchmarkHistory;
  } catch (error) {
    if (
      error instanceof Error
      && (
        error.message.includes("No such file")
        || error.message.includes("ENOENT")
      )
    ) {
      return { entries: [] };
    }

    throw error;
  }
}

function rawBenchmarkFromReport(report: BenchmarkReport): BenchmarkAppMap<RawAppBenchmark> {
  const entries = BENCHMARK_APP_KEYS.map(appKey => {
    const app = report.apps[appKey];
    return [appKey, {
      buildRunsMs: app.buildRunsMs,
      routes: {
        content: app.routes.content.runs,
        data: app.routes.data.runs,
      },
    }];
  });

  return Object.fromEntries(entries) as BenchmarkAppMap<RawAppBenchmark>;
}

function assertCompleteRawBenchmarkMap(raw: Partial<BenchmarkAppMap<RawAppBenchmark>>): asserts raw is BenchmarkAppMap<RawAppBenchmark> {
  const missingAppKeys = BENCHMARK_APP_KEYS.filter(appKey => !raw[appKey]);
  if (missingAppKeys.length > 0) {
    throw new Error(`Missing benchmark results for: ${missingAppKeys.join(", ")}.`);
  }
}

async function findAvailablePort(startPort: number): Promise<number> {
  for (let port = startPort; port < startPort + 100; port += 1) {
    const result = Bun.spawnSync({
      cmd: ["lsof", "-nP", `-iTCP:${port}`, "-sTCP:LISTEN"],
      stdout: "pipe",
      stderr: "pipe",
    });

    if (result.exitCode !== 0) {
      return port;
    }
  }

  throw new Error(`Unable to find a free local port starting at ${startPort}.`);
}

async function readMachineLabel(): Promise<string> {
  for (const command of [["sysctl", "-n", "machdep.cpu.brand_string"], ["uname", "-sm"]] as const) {
    const result = Bun.spawnSync({
      cmd: [...command],
      stdout: "pipe",
      stderr: "pipe",
    });

    if (result.exitCode === 0) {
      const value = new TextDecoder().decode(result.stdout).trim();
      if (value) {
        return value;
      }
    }
  }

  return "unknown machine";
}

async function buildEnvironment(options: {
  nodeRuntimes?: {
    node22: NodeRuntime;
    node24: NodeRuntime;
  };
  previousEnvironment?: BenchmarkEnvironment;
}) {
  const paths = getBenchmarkFixturePaths(ROOT);
  const nodeModulesDir = path.join(ROOT, "node_modules");

  return {
    machine: await readMachineLabel(),
    platform: process.platform,
    arch: process.arch,
    bunVersion: Bun.version,
    node22Version: options.nodeRuntimes?.node22.version ?? options.previousEnvironment?.node22Version ?? "not run",
    node24Version: options.nodeRuntimes?.node24.version ?? options.previousEnvironment?.node24Version ?? "not run",
    rbssrVersion: await readInstalledPackageVersion([
      path.join(paths.rbssrAppDir, "node_modules/react-bun-ssr/package.json"),
      path.join(nodeModulesDir, "react-bun-ssr/package.json"),
    ]),
    next15Version: await readInstalledPackageVersion([
      path.join(paths.next15AppDir, "node_modules/next/package.json"),
      path.join(nodeModulesDir, "next/package.json"),
    ]),
    next15MdxVersion: await readInstalledPackageVersion([
      path.join(paths.next15AppDir, "node_modules/@next/mdx/package.json"),
      path.join(nodeModulesDir, "@next/mdx/package.json"),
    ]),
    next16Version: await readInstalledPackageVersion([
      path.join(paths.nextAppDir, "node_modules/next/package.json"),
      path.join(nodeModulesDir, "next/package.json"),
    ]),
    next16MdxVersion: await readInstalledPackageVersion([
      path.join(paths.nextAppDir, "node_modules/@next/mdx/package.json"),
      path.join(nodeModulesDir, "@next/mdx/package.json"),
    ]),
    autocannonVersion: await readInstalledPackageVersion([
      path.join(nodeModulesDir, "autocannon/package.json"),
    ]),
  };
}

async function runAppBenchmarks(options: {
  name: string;
  appDir: string;
  buildCommand: string[];
  defaultPort: number;
  startCommand: (port: number) => string[];
  cleanPaths: string[];
  env?: Record<string, string>;
}): Promise<RawAppBenchmark> {
  console.log(`[bench] ${options.name}: selecting port and building`);
  const port = await findAvailablePort(options.defaultPort);
  const portEnv = {
    ...options.env,
    PORT: String(port),
  };
  const buildRunsMs = await runBuildSeries({
    appDir: options.appDir,
    buildCommand: options.buildCommand,
    cleanPaths: options.cleanPaths,
    env: portEnv,
  });
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`[bench] ${options.name}: starting server on ${baseUrl}`);

  const server = await startServer({
    name: options.name,
    command: options.startCommand(port),
    cwd: options.appDir,
    readyUrl: `${baseUrl}/`,
    port,
    env: portEnv,
  });

  try {
    console.log(`[bench] ${options.name}: running route benchmarks`);
    const routes = await runRouteBenchmarks(baseUrl);
    return {
      buildRunsMs,
      routes,
    };
  } finally {
    await stopServer(server);
  }
}

async function main(): Promise<void> {
  const paths = getBenchmarkFixturePaths(ROOT);
  const selectedAppKeys = parseBenchmarkAppKeys(process.env.BENCH_APP_KEYS);
  const isPartialRun = !isFullBenchmarkSelection(selectedAppKeys);
  const previousReport = isPartialRun ? await readPreviousReport(paths.latestJsonFile) : null;
  if (isPartialRun && !previousReport) {
    throw new Error(`BENCH_APP_KEYS=${process.env.BENCH_APP_KEYS} requires an existing report at ${paths.latestJsonFile}.`);
  }

  const nodeRuntimes = needsNodeRuntimes(selectedAppKeys)
    ? {
      node22: resolveNodeRuntime(22),
      node24: resolveNodeRuntime(24),
    }
    : undefined;
  const raw: Partial<BenchmarkAppMap<RawAppBenchmark>> = previousReport
    ? rawBenchmarkFromReport(previousReport)
    : {};

  console.log("[bench] syncing fixtures");
  console.log(`[bench] selected apps: ${Array.from(selectedAppKeys).join(", ")}`);
  if (nodeRuntimes) {
    console.log(`[bench] using Node 22 ${nodeRuntimes.node22.version} at ${nodeRuntimes.node22.binaryPath}`);
    console.log(`[bench] using Node 24 ${nodeRuntimes.node24.version} at ${nodeRuntimes.node24.binaryPath}`);
  } else if (previousReport) {
    console.log("[bench] preserving Node-backed rows from previous report");
  }
  await syncBenchmarkFixtures(ROOT);
  await ensureDir(paths.resultsDir);

  try {
    if (selectedAppKeys.has("rbssr")) {
      raw.rbssr = await runAppBenchmarks({
        name: 'rbssr benchmark app',
        appDir: paths.rbssrAppDir,
        buildCommand: ['bun', 'run', 'build'],
        defaultPort: 4300,
        startCommand: () => ['bun', 'run', 'start'],
        cleanPaths: ['dist', '.rbssr'],
      });
    }

    if (selectedAppKeys.has("next15Node22")) {
      if (!nodeRuntimes) {
        throw new Error("Node runtimes were not resolved for next15Node22.");
      }
      raw.next15Node22 = await runAppBenchmarks({
        name: 'Next.js 15 benchmark app (Node 22)',
        appDir: paths.next15AppDir,
        buildCommand: ['bun', 'run', 'build:node'],
        defaultPort: 4301,
        startCommand: () => ['bun', 'run', 'start:node'],
        cleanPaths: ['.next'],
        env: buildNodeRuntimeEnv(nodeRuntimes.node22),
      });
    }

    if (selectedAppKeys.has("next15Node24")) {
      if (!nodeRuntimes) {
        throw new Error("Node runtimes were not resolved for next15Node24.");
      }
      raw.next15Node24 = await runAppBenchmarks({
        name: 'Next.js 15 benchmark app (Node 24)',
        appDir: paths.next15AppDir,
        buildCommand: ['bun', 'run', 'build:node'],
        defaultPort: 4302,
        startCommand: () => ['bun', 'run', 'start:node'],
        cleanPaths: ['.next'],
        env: buildNodeRuntimeEnv(nodeRuntimes.node24),
      });
    }

    if (selectedAppKeys.has("next15Bun")) {
      raw.next15Bun = await runAppBenchmarks({
        name: 'Next.js 15 benchmark app (Bun)',
        appDir: paths.next15AppDir,
        buildCommand: ['bun', 'run', 'build:bun'],
        defaultPort: 4303,
        startCommand: () => ['bun', 'run', 'start:bun'],
        cleanPaths: ['.next'],
      });
    }

    if (selectedAppKeys.has("next16Node22")) {
      if (!nodeRuntimes) {
        throw new Error("Node runtimes were not resolved for next16Node22.");
      }
      raw.next16Node22 = await runAppBenchmarks({
        name: 'Next.js 16 benchmark app (Node 22)',
        appDir: paths.nextAppDir,
        buildCommand: ['bun', 'run', 'build:node'],
        defaultPort: 4304,
        startCommand: () => ['bun', 'run', 'start:node'],
        cleanPaths: ['.next'],
        env: buildNodeRuntimeEnv(nodeRuntimes.node22),
      });
    }

    if (selectedAppKeys.has("next16Node24")) {
      if (!nodeRuntimes) {
        throw new Error("Node runtimes were not resolved for next16Node24.");
      }
      raw.next16Node24 = await runAppBenchmarks({
        name: 'Next.js 16 benchmark app (Node 24)',
        appDir: paths.nextAppDir,
        buildCommand: ['bun', 'run', 'build:node'],
        defaultPort: 4305,
        startCommand: () => ['bun', 'run', 'start:node'],
        cleanPaths: ['.next'],
        env: buildNodeRuntimeEnv(nodeRuntimes.node24),
      });
    }

    if (selectedAppKeys.has("next16Bun")) {
      raw.next16Bun = await runAppBenchmarks({
        name: 'Next.js 16 benchmark app (Bun)',
        appDir: paths.nextAppDir,
        buildCommand: ['bun', 'run', 'build:bun'],
        defaultPort: 4306,
        startCommand: () => ['bun', 'run', 'start:bun'],
        cleanPaths: ['.next'],
      });
    }
    assertCompleteRawBenchmarkMap(raw);

    const report = createBenchmarkReport({
      generatedAt: new Date().toISOString(),
      config: BENCHMARK_CONFIG,
      environment: await buildEnvironment({
        nodeRuntimes,
        previousEnvironment: previousReport?.environment,
      }),
      benchmarkedAppKeys: Array.from(selectedAppKeys),
      raw,
    });
    const history = appendBenchmarkHistoryEntry(
      await readPreviousHistory(paths.historyJsonFile),
      report,
    );
    const summaryMarkdown = renderBenchmarkSummaryMarkdown(report);
    const historyMarkdown = renderBenchmarkHistoryMarkdown(history);

    await Promise.all([
      writeText(paths.latestJsonFile, `${JSON.stringify(report, null, 2)}\n`),
      writeText(paths.latestMarkdownFile, summaryMarkdown),
      writeText(paths.historyJsonFile, `${JSON.stringify(history, null, 2)}\n`),
      writeText(paths.historyMarkdownFile, historyMarkdown),
    ]);
  } finally {
    await Promise.all([
      removePath(path.join(paths.rbssrAppDir, "dist")),
      removePath(path.join(paths.rbssrAppDir, ".rbssr")),
      removePath(path.join(paths.next15AppDir, ".next")),
      removePath(path.join(paths.nextAppDir, ".next")),
    ]);
  }
}

await main();
