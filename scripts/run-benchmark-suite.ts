import path from "node:path";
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
  createBenchmarkReport,
  renderBenchmarkSummaryMarkdown,
  type BenchmarkConfig,
  type RawAppBenchmark,
  type RouteBenchmarkRun,
} from "./benchmark-report.ts";

const ROOT = path.resolve(import.meta.dir, "..");
const BENCHMARK_CONFIG: BenchmarkConfig = {
  buildRuns: Number(process.env.BENCH_BUILD_RUNS ?? "5"),
  warmupRequests: Number(process.env.BENCH_WARMUP_REQUESTS ?? "200"),
  benchmarkRuns: Number(process.env.BENCH_BENCHMARK_RUNS ?? "5"),
  concurrency: Number(process.env.BENCH_CONCURRENCY ?? "50"),
  durationSeconds: Number(process.env.BENCH_DURATION_SECONDS ?? "20"),
};
const REQUEST_HEADERS = {
  "accept-encoding": "identity",
} as const;
const FETCH_TIMEOUT_MS = 10_000;

hdr.initWebAssemblySync();

interface StartedServer {
  process: Bun.Subprocess;
  stdoutPromise: Promise<string>;
  stderrPromise: Promise<string>;
  name: string;
  port: number;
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

async function buildEnvironment() {
  const paths = getBenchmarkFixturePaths(ROOT);
  const nodeModulesDir = path.join(ROOT, "node_modules");
  const nodeVersionResult = Bun.spawnSync({
    cmd: ["node", "--version"],
    stdout: "pipe",
    stderr: "pipe",
  });

  return {
    machine: await readMachineLabel(),
    platform: process.platform,
    arch: process.arch,
    bunVersion: Bun.version,
    nodeVersion: nodeVersionResult.exitCode === 0
      ? new TextDecoder().decode(nodeVersionResult.stdout).trim()
      : "unknown",
    rbssrVersion: await readInstalledPackageVersion([
      path.join(paths.rbssrAppDir, "node_modules/react-bun-ssr/package.json"),
      path.join(nodeModulesDir, "react-bun-ssr/package.json"),
    ]),
    nextVersion: await readInstalledPackageVersion([
      path.join(paths.nextAppDir, "node_modules/next/package.json"),
      path.join(nodeModulesDir, "next/package.json"),
    ]),
    nextMdxVersion: await readInstalledPackageVersion([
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
}): Promise<RawAppBenchmark> {
  console.log(`[bench] ${options.name}: selecting port and building`);
  const port = await findAvailablePort(options.defaultPort);
  const portEnv = {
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
  console.log("[bench] syncing fixtures");
  await syncBenchmarkFixtures(ROOT);
  await ensureDir(paths.resultsDir);

  try {
    const raw = {
      rbssr: await runAppBenchmarks({
        name: "rbssr benchmark app",
        appDir: paths.rbssrAppDir,
        buildCommand: ["bun", "run", "build"],
        defaultPort: 4300,
        startCommand: () => ["bun", "run", "start"],
        cleanPaths: ["dist", ".rbssr"],
      }),
      nextNode: await runAppBenchmarks({
        name: "Next.js benchmark app (Node)",
        appDir: paths.nextAppDir,
        buildCommand: ["bun", "run", "build:node"],
        defaultPort: 4301,
        startCommand: () => ["bun", "run", "start:node"],
        cleanPaths: [".next"],
      }),
      nextBun: await runAppBenchmarks({
        name: "Next.js benchmark app (Bun)",
        appDir: paths.nextAppDir,
        buildCommand: ["bun", "run", "build:bun"],
        defaultPort: 4302,
        startCommand: () => ["bun", "run", "start:bun"],
        cleanPaths: [".next"],
      }),
    };

    const report = createBenchmarkReport({
      generatedAt: new Date().toISOString(),
      config: BENCHMARK_CONFIG,
      environment: await buildEnvironment(),
      raw,
    });
    const summaryMarkdown = renderBenchmarkSummaryMarkdown(report);

    await Promise.all([
      writeText(paths.latestJsonFile, `${JSON.stringify(report, null, 2)}\n`),
      writeText(paths.latestMarkdownFile, summaryMarkdown),
    ]);
  } finally {
    await Promise.all([
      removePath(path.join(paths.rbssrAppDir, "dist")),
      removePath(path.join(paths.rbssrAppDir, ".rbssr")),
      removePath(path.join(paths.nextAppDir, ".next")),
    ]);
  }
}

await main();
