import path from "node:path";
import { readText, writeText } from "./fs-utils.ts";
import {
  appendBenchmarkHistoryEntry,
  renderBenchmarkHistoryMarkdown,
  renderBenchmarkSummaryMarkdown,
  type BenchmarkHistory,
  type BenchmarkReport,
} from "./benchmark-report.ts";

const ROOT = path.resolve(import.meta.dir, "..");
const RESULTS_DIR = path.join(ROOT, "results");
const JSON_FILE = path.join(RESULTS_DIR, "rbssr-vs-next.latest.json");
const MARKDOWN_FILE = path.join(RESULTS_DIR, "rbssr-vs-next.latest.md");
const HISTORY_JSON_FILE = path.join(RESULTS_DIR, "rbssr-vs-next.history.json");
const HISTORY_MARKDOWN_FILE = path.join(RESULTS_DIR, "rbssr-vs-next.history.md");

async function readHistory(): Promise<BenchmarkHistory> {
  try {
    return JSON.parse(await readText(HISTORY_JSON_FILE)) as BenchmarkHistory;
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

const report = JSON.parse(await readText(JSON_FILE)) as BenchmarkReport;
const history = appendBenchmarkHistoryEntry(await readHistory(), report);

await Promise.all([
  writeText(MARKDOWN_FILE, renderBenchmarkSummaryMarkdown(report)),
  writeText(HISTORY_JSON_FILE, `${JSON.stringify(history, null, 2)}\n`),
  writeText(HISTORY_MARKDOWN_FILE, renderBenchmarkHistoryMarkdown(history)),
]);
