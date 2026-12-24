/**
 * Pareto frontier analysis, effort recommendation, and Overthinking Tax calculator.
 * Zero dependencies.
 */

export const EFFORT_ORDER = Object.freeze(['none', 'low', 'medium', 'high', 'max']);

/**
 * Numeric rank for sorting reasoning effort levels from cheapest to heaviest.
 * @param {string} effort
 * @returns {number}
 */
export function effortRank(effort) {
  const idx = EFFORT_ORDER.indexOf(String(effort).toLowerCase());
  return idx === -1 ? EFFORT_ORDER.length : idx;
}

/**
 * Compute mean of a numeric array.
 * @param {number[]} values
 * @returns {number}
 */
function mean(values) {
  if (values.length === 0) return 0;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

/**
 * Compute percentile (0..100) using nearest-rank interpolation.
 * @param {number[]} values
 * @param {number} p
 * @returns {number}
 */
function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

/**
 * Aggregate raw run records by a grouping key function.
 * @param {Array<object>} runs
 * @param {(run: object) => string} keyFn
 * @returns {Array<object>}
 */
function aggregateGroup(runs, keyFn) {
  const buckets = new Map();
  for (const run of runs) {
    const key = keyFn(run);
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        model: run.model,
        category: run.category,
        effort: String(run.effort).toLowerCase(),
        runs: [],
      };
      buckets.set(key, bucket);
    }
    bucket.runs.push(run);
  }

  const results = [];
  for (const bucket of buckets.values()) {
    const items = bucket.runs;
    const scores = items.map((r) => Number(r.score ?? (r.pass ? 1 : 0)));
    const passes = items.map((r) => (r.pass !== undefined ? (r.pass ? 1 : 0) : Number(r.score ?? 0) >= 1 ? 1 : 0));
    const costs = items.map((r) => Number(r.costUsd ?? r.cost ?? 0));
    const thinkingTokens = items.map((r) => Number(r.thinkingTokens ?? 0));
    const inputTokens = items.map((r) => Number(r.inputTokens ?? 0));
    const outputTokens = items.map((r) => Number(r.outputTokens ?? 0));
    const latencies = items.map((r) => Number(r.latencyMs ?? 0));
    const totalCost = costs.reduce((a, b) => a + b, 0);

    results.push({
      model: bucket.model,
      category: bucket.category,
      effort: bucket.effort,
      effortRank: effortRank(bucket.effort),
      count: items.length,
      avgScore: round(mean(scores), 4),
      passRate: round(mean(passes), 4),
      totalCostUsd: round(totalCost, 6),
      avgCostUsd: round(mean(costs), 6),
      avgThinkingTokens: Math.round(mean(thinkingTokens)),
      avgInputTokens: Math.round(mean(inputTokens)),
      avgOutputTokens: Math.round(mean(outputTokens)),
      avgLatencyMs: Math.round(mean(latencies)),
      p95LatencyMs: Math.round(percentile(latencies, 95)),
    });
  }

  return results;
}

/**
 * Round a floating point number to `digits` decimal places.
 * @param {number} value
 * @param {number} digits
 * @returns {number}
 */
export function round(value, digits = 4) {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/**
 * Compute Pareto-optimal points maximizing `avgScore` and minimizing `avgCostUsd`.
 * A point is dominated if another point has <= cost and >= score, with at least one strict inequality.
 * Returns a copy of all points annotated with `isPareto`, sorted by cost ascending then score descending.
 *
 * @param {Array<object>} points
 * @returns {Array<object>}
 */
export function computeParetoFrontier(points) {
  const annotated = points.map((pt) => {
    let dominated = false;
    for (const other of points) {
      if (other === pt) continue;
      const cheaperOrEqual = other.avgCostUsd <= pt.avgCostUsd + 1e-12;
      const betterOrEqual = other.avgScore >= pt.avgScore - 1e-12;
      const strictlyBetter =
        other.avgCostUsd < pt.avgCostUsd - 1e-12 || other.avgScore > pt.avgScore + 1e-12;
      if (cheaperOrEqual && betterOrEqual && strictlyBetter) {
        dominated = true;
        break;
      }
    }
    return { ...pt, isPareto: !dominated };
  });

  annotated.sort((a, b) => {
    if (a.avgCostUsd !== b.avgCostUsd) return a.avgCostUsd - b.avgCostUsd;
    if (b.avgScore !== a.avgScore) return b.avgScore - a.avgScore;
    return a.effortRank - b.effortRank;
  });

  return annotated;
}

/**
 * Pick the cheapest point whose `avgScore` is within `tolerance` of the highest `avgScore` in `points`.
 * Ties on cost break by higher score, then lower effort rank.
 *
 * @param {Array<object>} points
 * @param {number} tolerance
 * @returns {object|null}
 */
export function recommendWithinTolerance(points, tolerance = 0.02) {
  if (!points || points.length === 0) return null;
  const maxScore = Math.max(...points.map((p) => p.avgScore));
  const threshold = maxScore - tolerance - 1e-12;
  const eligible = points.filter((p) => p.avgScore >= threshold);
  eligible.sort((a, b) => {
    if (a.avgCostUsd !== b.avgCostUsd) return a.avgCostUsd - b.avgCostUsd;
    if (b.avgScore !== a.avgScore) return b.avgScore - a.avgScore;
    return a.effortRank - b.effortRank;
  });
  return eligible[0] ?? null;
}

/**
 * Pick the baseline "overthinking" point for a group: highest effort rank, breaking ties by highest cost.
 *
 * @param {Array<object>} points
 * @returns {object|null}
 */
function pickBaseline(points) {
  if (!points || points.length === 0) return null;
  return [...points].sort((a, b) => {
    if (b.effortRank !== a.effortRank) return b.effortRank - a.effortRank;
    return b.avgCostUsd - a.avgCostUsd;
  })[0];
}

/**
 * Analyze an array of benchmark run records and produce full Pareto stats,
 * optimal effort recommendations, and the Overthinking Tax summary.
 *
 * @param {Array<object>} runs
 * @param {object} [options]
 * @param {number} [options.tolerance=0.02] - Max acceptable quality drop from best observed score (0..1)
 * @param {string} [options.source='replay'] - Data source identifier ('demo' | 'replay' | 'live')
 * @returns {object}
 */
export function analyzeRuns(runs, options = {}) {
  if (!Array.isArray(runs) || runs.length === 0) {
    throw new Error('Cannot analyze an empty list of runs.');
  }

  const tolerance = Number.isFinite(options.tolerance) ? Number(options.tolerance) : 0.02;
  const source = options.source ?? 'replay';

  const normalizedRuns = runs.map((r) => ({
    ...r,
    model: r.model ?? 'unknown-model',
    category: r.category ?? 'general',
    effort: String(r.effort ?? 'medium').toLowerCase(),
    score: Number(r.score ?? (r.pass ? 1 : 0)),
    pass: r.pass !== undefined ? Boolean(r.pass) : Number(r.score ?? 0) >= 1,
    costUsd: Number(r.costUsd ?? r.cost ?? 0),
    thinkingTokens: Number(r.thinkingTokens ?? 0),
    inputTokens: Number(r.inputTokens ?? 0),
    outputTokens: Number(r.outputTokens ?? 0),
    latencyMs: Number(r.latencyMs ?? 0),
  }));

  const models = [...new Set(normalizedRuns.map((r) => r.model))].sort();
  const categories = [...new Set(normalizedRuns.map((r) => r.category))].sort();
  const efforts = [...new Set(normalizedRuns.map((r) => r.effort))].sort(
    (a, b) => effortRank(a) - effortRank(b)
  );

  // Per (model, category, effort)
  const cellsRaw = aggregateGroup(
    normalizedRuns,
    (r) => `${r.model}\0${r.category}\0${r.effort}`
  );

  // Overall per (model, effort) — averaged evenly across prompts
  const byModelEffortRaw = aggregateGroup(
    normalizedRuns,
    (r) => `${r.model}\0${r.effort}`
  ).map((row) => ({ ...row, category: 'all' }));

  const overallFrontier = computeParetoFrontier(byModelEffortRaw);

  // Per-model recommendations & overthinking tax
  const modelSummaries = models.map((model) => {
    const modelPoints = computeParetoFrontier(
      byModelEffortRaw.filter((p) => p.model === model)
    );
    const recommended = recommendWithinTolerance(modelPoints, tolerance);
    const baseline = pickBaseline(modelPoints);
    const maxScore = Math.max(...modelPoints.map((p) => p.avgScore));
    const wastedCostUsd =
      baseline && recommended ? Math.max(0, baseline.avgCostUsd - recommended.avgCostUsd) : 0;
    const taxPct =
      baseline && baseline.avgCostUsd > 0 ? (wastedCostUsd / baseline.avgCostUsd) * 100 : 0;

    return {
      model,
      bestScore: round(maxScore, 4),
      recommendedEffort: recommended?.effort ?? null,
      recommendedScore: recommended?.avgScore ?? 0,
      recommendedCostUsd: recommended?.avgCostUsd ?? 0,
      recommendedLatencyMs: recommended?.avgLatencyMs ?? 0,
      baselineEffort: baseline?.effort ?? null,
      baselineScore: baseline?.avgScore ?? 0,
      baselineCostUsd: baseline?.avgCostUsd ?? 0,
      baselineLatencyMs: baseline?.avgLatencyMs ?? 0,
      qualityDelta: round((recommended?.avgScore ?? 0) - (baseline?.avgScore ?? 0), 4),
      wastedCostUsd: round(wastedCostUsd, 6),
      overthinkingTaxPct: round(taxPct, 2),
      points: modelPoints,
    };
  });

  // Per-category recommendations (across all models & efforts)
  const categorySummaries = categories.map((category) => {
    const catPoints = computeParetoFrontier(cellsRaw.filter((c) => c.category === category));
    const recommended = recommendWithinTolerance(catPoints, tolerance);
    const baseline = pickBaseline(catPoints);
    const maxScore = Math.max(...catPoints.map((p) => p.avgScore));

    // Also compute best effort per model inside this category
    const perModel = models
      .map((model) => {
        const pts = catPoints.filter((p) => p.model === model);
        if (pts.length === 0) return null;
        const rec = recommendWithinTolerance(pts, tolerance);
        const base = pickBaseline(pts);
        const wasted = base && rec ? Math.max(0, base.avgCostUsd - rec.avgCostUsd) : 0;
        const tax = base && base.avgCostUsd > 0 ? (wasted / base.avgCostUsd) * 100 : 0;
        return {
          model,
          recommendedEffort: rec?.effort ?? null,
          recommendedScore: rec?.avgScore ?? 0,
          recommendedCostUsd: rec?.avgCostUsd ?? 0,
          baselineEffort: base?.effort ?? null,
          baselineScore: base?.avgScore ?? 0,
          baselineCostUsd: base?.avgCostUsd ?? 0,
          wastedCostUsd: round(wasted, 6),
          overthinkingTaxPct: round(tax, 2),
        };
      })
      .filter(Boolean);

    const avgBaselineCost = mean(perModel.map((m) => m.baselineCostUsd));
    const avgRecommendedCost = mean(perModel.map((m) => m.recommendedCostUsd));
    const avgWasted = Math.max(0, avgBaselineCost - avgRecommendedCost);
    const catTaxPct = avgBaselineCost > 0 ? (avgWasted / avgBaselineCost) * 100 : 0;

    return {
      category,
      bestScore: round(maxScore, 4),
      recommendedModel: recommended?.model ?? null,
      recommendedEffort: recommended?.effort ?? null,
      recommendedScore: recommended?.avgScore ?? 0,
      recommendedCostUsd: recommended?.avgCostUsd ?? 0,
      recommendedThinkingTokens: recommended?.avgThinkingTokens ?? 0,
      recommendedLatencyMs: recommended?.avgLatencyMs ?? 0,
      baselineModel: baseline?.model ?? null,
      baselineEffort: baseline?.effort ?? null,
      baselineScore: baseline?.avgScore ?? 0,
      baselineCostUsd: baseline?.avgCostUsd ?? 0,
      qualityDelta: round((recommended?.avgScore ?? 0) - (baseline?.avgScore ?? 0), 4),
      overthinkingTaxPct: round(catTaxPct, 2),
      perModel,
      points: catPoints,
    };
  });

  // Aggregate total Overthinking Tax across all models comparing max effort vs recommended effort per category
  let totalBaselineCost = 0;
  let totalOptimalCost = 0;
  let totalBaselineWeightedScore = 0;
  let totalOptimalWeightedScore = 0;
  let pairCount = 0;

  for (const cat of categorySummaries) {
    for (const pm of cat.perModel) {
      totalBaselineCost += pm.baselineCostUsd;
      totalOptimalCost += pm.recommendedCostUsd;
      totalBaselineWeightedScore += pm.baselineScore;
      totalOptimalWeightedScore += pm.recommendedScore;
      pairCount += 1;
    }
  }

  const totalWastedCost = Math.max(0, totalBaselineCost - totalOptimalCost);
  const overthinkingTaxPct =
    totalBaselineCost > 0 ? (totalWastedCost / totalBaselineCost) * 100 : 0;
  const avgBaselineQuality = pairCount > 0 ? totalBaselineWeightedScore / pairCount : 0;
  const avgOptimalQuality = pairCount > 0 ? totalOptimalWeightedScore / pairCount : 0;
  const savingsPer1kCalls = pairCount > 0 ? (totalWastedCost / pairCount) * 1000 : 0;

  // Annotate cells with Pareto flag within their category
  const cells = [];
  for (const cat of categorySummaries) {
    for (const pt of cat.points) {
      cells.push(pt);
    }
  }

  return {
    meta: {
      source,
      tolerance: round(tolerance, 4),
      totalRuns: normalizedRuns.length,
      models,
      categories,
      efforts,
      generatedAt: new Date().toISOString(),
    },
    summary: {
      overthinkingTaxPct: round(overthinkingTaxPct, 2),
      avgBaselineCostUsd: round(pairCount > 0 ? totalBaselineCost / pairCount : 0, 6),
      avgOptimalCostUsd: round(pairCount > 0 ? totalOptimalCost / pairCount : 0, 6),
      avgWastedCostUsd: round(pairCount > 0 ? totalWastedCost / pairCount : 0, 6),
      savingsPer1kCallsUsd: round(savingsPer1kCalls, 2),
      avgBaselineQuality: round(avgBaselineQuality, 4),
      avgOptimalQuality: round(avgOptimalQuality, 4),
      qualityDelta: round(avgOptimalQuality - avgBaselineQuality, 4),
      recommendedOverall: recommendWithinTolerance(overallFrontier, tolerance),
      baselineOverall: pickBaseline(overallFrontier),
    },
    overallFrontier,
    models: modelSummaries,
    categories: categorySummaries,
    cells,
  };
}
