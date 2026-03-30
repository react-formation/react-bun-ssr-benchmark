import path from "node:path";
import { promises as fs } from "node:fs";

export async function readBenchmarkData(filePath = path.join(process.cwd(), "benchmark-data.json")) {
  return JSON.parse(await fs.readFile(filePath, "utf8"));
}

export function summarizeBenchmarkItems(items) {
  let openItems = 0;
  let shippedItems = 0;
  let highPriorityItems = 0;
  let totalScore = 0;

  for (const item of items) {
    totalScore += item.score;

    if (item.status === "open") {
      openItems += 1;
    }

    if (item.status === "shipped") {
      shippedItems += 1;
    }

    if (item.priority === "high") {
      highPriorityItems += 1;
    }
  }

  return {
    totalItems: items.length,
    openItems,
    shippedItems,
    highPriorityItems,
    totalScore,
  };
}
