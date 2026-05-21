import { ServiceScore } from "./contractReader";

// ─── Types ──────────────────────────────────────────────────────────────────

export interface RecommendedService {
  service: ServiceScore;
  estimatedCost: string;
  confidenceReason: string;
  rank: number;
}

export interface RecommendationResult {
  recommended: RecommendedService[];
  totalBudget: string;
  estimatedTotal: string;
  budgetSufficient: boolean;
  analysisNote: string;
}

// ─── Service Price Registry ────────────────────────────────────────────────

/**
 * Maps service categories to typical prices in wei KXUSD.
 * These are defaults; real prices come from on-chain service records.
 */
const CATEGORY_PRICES: Record<string, bigint> = {
  search: BigInt("10000000000000000"),    // 0.01 KXUSD
  extraction: BigInt("10000000000000000"), // 0.01 KXUSD
  verification: BigInt("5000000000000000"), // 0.005 KXUSD
  monitoring: BigInt("2000000000000000"),  // 0.002 KXUSD
};

const DEFAULT_PRICE = BigInt("10000000000000000"); // 0.01 KXUSD

/**
 * Estimate the cost per call for a service based on its category.
 */
function estimateServicePrice(service: ServiceScore): bigint {
  const categoryLower = service.category.toLowerCase();
  for (const [key, price] of Object.entries(CATEGORY_PRICES)) {
    if (categoryLower.includes(key)) {
      return price;
    }
  }
  return DEFAULT_PRICE;
}

/**
 * Generate a human-readable confidence reason for a service recommendation.
 *
 * Format: "98.2% reliability over 47 probes, avg 234ms"
 */
function generateConfidenceReason(service: ServiceScore): string {
  const reliabilityPct = (service.reliability).toFixed(1);
  const probes = service.totalProbes;
  const latency = service.avgLatency;

  if (probes === 0) {
    return "No probe data available — untested service";
  }

  return `${reliabilityPct}% reliability over ${probes} probes, avg ${latency}ms`;
}

// ─── Main Recommendation Function ──────────────────────────────────────────

/**
 * Recommend services based on budget and task description.
 *
 * Logic:
 * 1. Filter services where isHealthy === true
 * 2. Sort by compositeScore descending
 * 3. For each service, estimate its cost
 * 4. Select up to 3 services that together fit within budget
 * 5. If no services fit budget: return all sorted with budgetSufficient: false
 *
 * @param scores - All service scores from the contract
 * @param budget - Budget in wei (KXUSD)
 * @param taskDescription - Description of the task to match services
 */
export function recommendServices(
  scores: ServiceScore[],
  budget: bigint,
  taskDescription: string
): RecommendationResult {
  // Step 1: Filter healthy services
  const healthyServices = scores.filter((s) => s.isHealthy);

  // Step 2: Sort by compositeScore descending
  const sorted = [...healthyServices].sort(
    (a, b) => b.compositeScore - a.compositeScore
  );

  // Step 3 & 4: Select up to 3 services that fit within budget
  const recommended: RecommendedService[] = [];
  let totalEstimated = BigInt(0);

  for (const service of sorted) {
    if (recommended.length >= 3) break;

    const cost = estimateServicePrice(service);

    // Check if adding this service would exceed budget
    // Budget of 0 means we still list services but mark insufficient
    if (budget > BigInt(0) && totalEstimated + cost > budget) {
      // Skip this service — doesn't fit in remaining budget
      continue;
    }

    totalEstimated += cost;
    recommended.push({
      service,
      estimatedCost: cost.toString(),
      confidenceReason: generateConfidenceReason(service),
      rank: recommended.length + 1,
    });
  }

  // If no services fit budget but there are healthy ones, return all sorted
  const budgetSufficient = recommended.length > 0 && (budget === BigInt(0) ? false : true);

  // If no recommendations were selected (budget too small or no healthy services),
  // return top 3 sorted regardless of budget, but mark budgetSufficient: false
  if (recommended.length === 0 && sorted.length > 0) {
    for (const service of sorted.slice(0, 3)) {
      const cost = estimateServicePrice(service);
      totalEstimated += cost;
      recommended.push({
        service,
        estimatedCost: cost.toString(),
        confidenceReason: generateConfidenceReason(service),
        rank: recommended.length + 1,
      });
    }
  }

  const totalProbesAcrossAll = scores.reduce((sum, s) => sum + s.totalProbes, 0);

  return {
    recommended,
    totalBudget: budget.toString(),
    estimatedTotal: totalEstimated.toString(),
    budgetSufficient,
    analysisNote: `Based on ${totalProbesAcrossAll} on-chain probe records across ${scores.length} services. Scores updated in real-time.`,
  };
}
