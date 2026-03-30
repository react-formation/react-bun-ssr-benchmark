import path from "node:path";
import { readText, writeText } from "./fs-utils.ts";
import { renderBenchmarkSummaryMarkdown, type BenchmarkReport } from "./benchmark-report.ts";

const ROOT = path.resolve(import.meta.dir, "..");
const RESULTS_DIR = path.join(ROOT, "results");
const JSON_FILE = path.join(RESULTS_DIR, "rbssr-vs-next.latest.json");
const MARKDOWN_FILE = path.join(RESULTS_DIR, "rbssr-vs-next.latest.md");

const report = JSON.parse(await readText(JSON_FILE)) as BenchmarkReport;
await writeText(MARKDOWN_FILE, renderBenchmarkSummaryMarkdown(report));
