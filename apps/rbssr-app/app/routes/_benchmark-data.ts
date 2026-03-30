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

export interface BenchmarkCatalogSummary {
  totalItems: number;
  openItems: number;
  shippedItems: number;
  highPriorityItems: number;
  totalScore: number;
}

export function summarizeBenchmarkItems(items: BenchmarkCatalogItem[]): BenchmarkCatalogSummary {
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
