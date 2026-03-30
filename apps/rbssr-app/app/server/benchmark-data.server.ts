import path from "node:path";
import type { BenchmarkCatalogItem } from "../routes/_benchmark-data";

const DATA_FILE = path.join(process.cwd(), "benchmark-data.json");

export async function loadBenchmarkDataRouteState() {
  const items = await Bun.file(DATA_FILE).json() as BenchmarkCatalogItem[];

  return {
    items,
    generatedAt: new Date().toISOString(),
  };
}
