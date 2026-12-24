/**
 * Terminal table, shareable dark-theme SVG Pareto chart, and self-contained
 * interactive HTML dashboard for `overthink`.
 * Zero dependencies.
 */

import { EFFORT_ORDER } from './pareto.mjs';
import { buildRouterConfig, renderAgentsRoutingMd } from './router.mjs';

const MODEL_COLORS = [
  '#38bdf8', // sky-400
  '#a78bfa', // violet-400
  '#34d399', // emerald-400
  '#fbbf24', // amber-400
  '#fb7185', // rose-400
];

function modelColor(model, models) {
  const idx = models.indexOf(model);
  return MODEL_COLORS[(idx === -1 ? 0 : idx) % MODEL_COLORS.length];
}

function escapeXml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function fmtUsd(value) {
  if (value === 0) return '$0.0000';
  if (value < 0.001) return `$${value.toFixed(5)}`;
  if (value < 0.1) return `$${value.toFixed(4)}`;
  return `$${value.toFixed(3)}`;
}

function fmtPct(value, digits = 1) {
  return `${(value * 100).toFixed(digits)}%`;
}

function makeAnsi(enabled) {
  const wrap = (open, close) => (s) => (enabled ? `\x1b[${open}m${s}\x1b[${close}m` : String(s));
  return {
    bold: wrap('1', '22'),
    dim: wrap('2', '22'),
    cyan: wrap('36', '39'),
    green: wrap('32', '39'),
    yellow: wrap('33', '39'),
    red: wrap('31', '39'),
    magenta: wrap('35', '39'),
  };
}

function padRight(str, len) {
  const s = String(str);
  if (s.length >= len) return len > 2 ? s.slice(0, len - 2) + '… ' : s;
  return s + ' '.repeat(len - s.length);
}

function padLeft(str, len) {
  const s = String(str);
  return s.length >= len ? s : ' '.repeat(len - s.length) + s;
}

/**
 * Render a crisp terminal report with Overthinking Tax banner and Pareto table.
 * @param {object} analysis
 * @param {object} [options]
 * @param {boolean} [options.color=true]
 * @returns {string}
 */
export function renderTerminal(analysis, options = {}) {
  const useColor = options.color !== false && !process.env.NO_COLOR;
  const c = makeAnsi(useColor);
  const { meta, summary, categories, models } = analysis;

  const lines = [];
  lines.push('');
  lines.push(c.bold(c.cyan('  OVERTHINK  —  Reasoning-Effort Pareto Meter')));
  lines.push(
    c.dim(
      `  source: ${meta.source} | runs: ${meta.totalRuns} | models: ${meta.models.length} | tolerance: ${(meta.tolerance * 100).toFixed(1)}%`
    )
  );
  lines.push('');

  // Overthinking Tax banner
  const taxColor =
    summary.overthinkingTaxPct >= 50
      ? c.red
      : summary.overthinkingTaxPct >= 25
        ? c.yellow
        : c.green;
  const deltaSign = summary.qualityDelta >= 0 ? '+' : '';
  const banner = [
    `┌${'─'.repeat(68)}┐`,
    `│  ${c.bold('OVERTHINKING TAX')}: ${taxColor(c.bold(`${summary.overthinkingTaxPct.toFixed(1)}%`))} of spend wasted for ~${deltaSign}${(summary.qualityDelta * 100).toFixed(2)}% quality diff`,
    `│  Avg max-effort cost: ${fmtUsd(summary.avgBaselineCostUsd)}  ->  Pareto optimal: ${c.green(fmtUsd(summary.avgOptimalCostUsd))}`,
    `│  Estimated savings:   ${c.green(c.bold(`$${summary.savingsPer1kCallsUsd.toFixed(2)} / 1,000 calls`))}`,
    `└${'─'.repeat(68)}┘`,
  ];
  // Align right border only when ANSI is disabled (keep clean layout in both modes)
  if (!useColor) {
    lines.push(banner[0]);
    for (let i = 1; i <= 3; i++) {
      const stripped = banner[i].replace(/│\s?/, '');
      lines.push(`│ ${padRight(stripped.trimEnd(), 66)} │`);
    }
    lines.push(banner[4]);
  } else {
    lines.push(...banner.map((l) => '  ' + l));
  }

  lines.push('');
  lines.push(c.bold('  Recommended Effort by Category'));
  lines.push(
    c.dim(
      '  ' +
        padRight('Category', 18) +
        padRight('Best Model', 20) +
        padRight('Effort', 9) +
        padLeft('Quality', 9) +
        padLeft('Cost/Call', 12) +
        padLeft('Tax Saved', 11)
    )
  );
  lines.push(c.dim('  ' + '─'.repeat(79)));

  for (const cat of categories) {
    lines.push(
      '  ' +
        padRight(cat.category, 18) +
        padRight(cat.recommendedModel ?? '-', 20) +
        c.cyan(padRight(cat.recommendedEffort ?? '-', 9)) +
        padLeft(fmtPct(cat.recommendedScore), 9) +
        padLeft(fmtUsd(cat.recommendedCostUsd), 12) +
        c.green(padLeft(`${cat.overthinkingTaxPct.toFixed(1)}%`, 11))
    );
  }

  lines.push('');
  lines.push(c.bold('  Overall Pareto Frontier (all categories combined)'));
  lines.push(
    c.dim(
      '  ' +
        padRight('Model', 20) +
        padRight('Effort', 9) +
        padLeft('Quality', 9) +
        padLeft('Avg Cost', 12) +
        padLeft('Think Tok', 11) +
        padLeft('Latency', 10) +
        padLeft('Pareto', 9)
    )
  );
  lines.push(c.dim('  ' + '─'.repeat(80)));

  const sortedModels = [...models].sort((a, b) => a.model.localeCompare(b.model));
  for (const m of sortedModels) {
    const pts = [...m.points].sort((a, b) => a.effortRank - b.effortRank);
    for (const pt of pts) {
      const isRec = pt.effort === m.recommendedEffort;
      const flag = pt.isPareto ? (isRec ? c.green('★ OPT') : c.cyan('★ YES')) : c.dim('  ·');
      lines.push(
        '  ' +
          padRight(pt.model, 20) +
          padRight(pt.effort, 9) +
          padLeft(fmtPct(pt.avgScore), 9) +
          padLeft(fmtUsd(pt.avgCostUsd), 12) +
          padLeft(String(pt.avgThinkingTokens), 11) +
          padLeft(`${pt.avgLatencyMs}ms`, 10) +
          '   ' +
          flag
      );
    }
    lines.push(
      c.dim(
        `  └─ ${m.model}: ${m.baselineEffort} (${fmtUsd(m.baselineCostUsd)}) -> ${m.recommendedEffort} (${fmtUsd(m.recommendedCostUsd)}) saves ${m.overthinkingTaxPct.toFixed(1)}%`
      )
    );
  }

  lines.push('');
  return lines.join('\n');
}

/**
 * Render a sharp, shareable dark-theme SVG Pareto chart.
 * @param {object} analysis
 * @returns {string}
 */
export function renderSvg(analysis) {
  const { meta, summary, overallFrontier, models, categories } = analysis;
  const width = 1120;
  const height = 640;

  // Plot geometry
  const padL = 82;
  const padT = 128;
  const plotW = 680;
  const plotH = 420;
  const plotR = padL + plotW;
  const plotB = padT + plotH;

  const maxCost = Math.max(
    ...overallFrontier.map((p) => p.avgCostUsd),
    0.001
  );
  const xMax = maxCost * 1.1;
  const minScore = Math.max(0, Math.floor((Math.min(...overallFrontier.map((p) => p.avgScore)) - 0.08) * 10) / 10);
  const yMin = Math.min(minScore, 0.5);
  const yMax = 1.0;

  const xScale = (cost) => padL + (cost / xMax) * plotW;
  const yScale = (score) => plotB - ((score - yMin) / Math.max(0.01, yMax - yMin)) * plotH;

  // Global Pareto frontier polyline sorted by cost ascending
  const frontierPts = overallFrontier
    .filter((p) => p.isPareto)
    .sort((a, b) => a.avgCostUsd - b.avgCostUsd);
  const frontierPath = frontierPts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xScale(p.avgCostUsd).toFixed(1)} ${yScale(p.avgScore).toFixed(1)}`)
    .join(' ');

  // Shaded "Overthinking Zone": region to the right of recommended point with minimal gain
  const rec = summary.recommendedOverall;
  const base = summary.baselineOverall;
  let overthinkZone = '';
  if (rec && base && base.avgCostUsd > rec.avgCostUsd) {
    const zx = xScale(rec.avgCostUsd);
    const zw = Math.max(8, plotR - zx);
    overthinkZone = `
    <rect x="${zx.toFixed(1)}" y="${padT}" width="${zw.toFixed(1)}" height="${plotH}" fill="url(#overthinkGrad)" />
    <line x1="${zx.toFixed(1)}" y1="${padT}" x2="${zx.toFixed(1)}" y2="${plotB}" stroke="#fb7185" stroke-width="1" stroke-dasharray="4 4" opacity="0.7" />
    <text x="${(zx + 10).toFixed(1)}" y="${padT + 22}" fill="#fda4af" font-size="11" font-weight="600" letter-spacing="0.06em">OVERTHINKING ZONE</text>
    <text x="${(zx + 10).toFixed(1)}" y="${padT + 38}" fill="#94a3b8" font-size="10">${summary.overthinkingTaxPct.toFixed(1)}% spend for ~${(summary.qualityDelta * 100).toFixed(2)}% gain</text>`;
  }

  // Grid lines
  const yTicks = [];
  for (let i = 0; i <= 5; i++) {
    const val = yMin + ((yMax - yMin) * i) / 5;
    const y = yScale(val);
    yTicks.push(`
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${plotR}" y2="${y.toFixed(1)}" stroke="#1e293b" stroke-width="1" />
      <text x="${padL - 12}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#64748b" font-size="11">${Math.round(val * 100)}%</text>`);
  }

  const xTicks = [];
  for (let i = 0; i <= 5; i++) {
    const val = (xMax * i) / 5;
    const x = xScale(val);
    xTicks.push(`
      <line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${plotB}" stroke="#1e293b" stroke-width="1" />
      <text x="${x.toFixed(1)}" y="${plotB + 20}" text-anchor="middle" fill="#64748b" font-size="11">${escapeXml(fmtUsd(val))}</text>`);
  }

  // Per-model curves and points
  const modelPaths = [];
  const dataPoints = [];
  for (const m of models) {
    const color = modelColor(m.model, meta.models);
    const ordered = [...m.points].sort((a, b) => a.effortRank - b.effortRank);
    const pathD = ordered
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xScale(p.avgCostUsd).toFixed(1)} ${yScale(p.avgScore).toFixed(1)}`)
      .join(' ');
    modelPaths.push(
      `<path d="${pathD}" fill="none" stroke="${color}" stroke-width="2" opacity="0.65" />`
    );

    for (const p of ordered) {
      const cx = xScale(p.avgCostUsd);
      const cy = yScale(p.avgScore);
      const r = p.isPareto ? 6.5 : 4.5;
      const isRec = p.effort === m.recommendedEffort;
      const labelY = cy - (p.effortRank % 2 === 0 ? 11 : -18);
      dataPoints.push(`
        <g>
          ${isRec ? `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="12" fill="${color}" opacity="0.18" />` : ''}
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" fill="${p.isPareto ? color : '#0f172a'}" stroke="${color}" stroke-width="2" />
          <text x="${cx.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" fill="${isRec ? '#f8fafc' : '#94a3b8'}" font-size="10" font-weight="${isRec ? '700' : '500'}">${escapeXml(p.effort)}</text>
        </g>`);
    }
  }

  // Model legend
  const legendItems = meta.models
    .map((model, idx) => {
      const color = modelColor(model, meta.models);
      const lx = padL + idx * 185;
      return `
      <g transform="translate(${lx}, ${plotB + 50})">
        <circle cx="6" cy="-4" r="5" fill="${color}" />
        <text x="18" y="0" fill="#cbd5e1" font-size="12" font-weight="500">${escapeXml(model)}</text>
      </g>`;
    })
    .join('');

  // Right-hand summary panel
  const panelX = 795;
  const panelW = 295;
  const catCards = categories
    .slice(0, 5)
    .map((cat, idx) => {
      const cy = 228 + idx * 62;
      return `
      <rect x="${panelX + 16}" y="${cy}" width="${panelW - 32}" height="52" rx="10" fill="#0f172a" stroke="#1e293b" />
      <text x="${panelX + 28}" y="${cy + 21}" fill="#e2e8f0" font-size="12" font-weight="600">${escapeXml(cat.category)}</text>
      <text x="${panelX + panelW - 28}" y="${cy + 21}" text-anchor="end" fill="#34d399" font-size="12" font-weight="700">${cat.overthinkingTaxPct.toFixed(0)}% saved</text>
      <text x="${panelX + 28}" y="${cy + 39}" fill="#94a3b8" font-size="11">${escapeXml(cat.recommendedModel)} · <tspan fill="#38bdf8" font-weight="600">${escapeXml(cat.recommendedEffort)}</tspan> (${fmtPct(cat.recommendedScore)})</text>`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif;">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#090d16" />
      <stop offset="100%" stop-color="#0f172a" />
    </linearGradient>
    <linearGradient id="overthinkGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#fb7185" stop-opacity="0.14" />
      <stop offset="100%" stop-color="#fb7185" stop-opacity="0.03" />
    </linearGradient>
  </defs>

  <rect width="${width}" height="${height}" fill="url(#bgGrad)" rx="16" />
  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" fill="none" stroke="#1e293b" rx="16" />

  <!-- Header -->
  <text x="36" y="48" fill="#f8fafc" font-size="24" font-weight="800" letter-spacing="-0.02em">overthink<tspan fill="#38bdf8">.</tspan> Reasoning-Effort Pareto</text>
  <text x="36" y="72" fill="#94a3b8" font-size="13">Quality vs. average cost per call across effort levels (${escapeXml(EFFORT_ORDER.join(' · '))})  |  tolerance: ${(meta.tolerance * 100).toFixed(1)}%</text>

  <!-- Tax Badge -->
  <rect x="815" y="24" width="275" height="62" rx="12" fill="#2a121b" stroke="#fb7185" stroke-opacity="0.55" />
  <text x="833" y="45" fill="#fda4af" font-size="10" font-weight="700" letter-spacing="0.08em">OVERTHINKING TAX</text>
  <text x="833" y="73" fill="#fff1f2" font-size="26" font-weight="800">${summary.overthinkingTaxPct.toFixed(1)}%</text>
  <text x="935" y="72" fill="#fda4af" font-size="12">wasted spend / call</text>

  <!-- Plot Frame -->
  <rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" rx="8" fill="#0b1120" stroke="#1e293b" />
  ${overthinkZone}
  ${yTicks.join('')}
  ${xTicks.join('')}

  <!-- Axes Labels -->
  <text x="${padL + plotW / 2}" y="${plotB + 36}" text-anchor="middle" fill="#64748b" font-size="11" letter-spacing="0.05em">AVERAGE COST PER CALL (USD)</text>
  <text x="26" y="${padT + plotH / 2}" text-anchor="middle" fill="#64748b" font-size="11" letter-spacing="0.05em" transform="rotate(-90 26 ${padT + plotH / 2})">EVALUATION QUALITY SCORE</text>

  <!-- Global Pareto Frontier -->
  <path d="${frontierPath}" fill="none" stroke="#f8fafc" stroke-width="2" stroke-dasharray="6 4" opacity="0.5" />

  <!-- Model Curves & Points -->
  ${modelPaths.join('\n  ')}
  ${dataPoints.join('\n  ')}

  <!-- Legend -->
  ${legendItems}

  <!-- Right Panel -->
  <rect x="${panelX}" y="${padT}" width="${panelW}" height="${plotH}" rx="12" fill="#0b1120" stroke="#1e293b" />
  <text x="${panelX + 18}" y="${padT + 30}" fill="#f8fafc" font-size="14" font-weight="700">Optimal Routing Plan</text>
  <text x="${panelX + 18}" y="${padT + 50}" fill="#34d399" font-size="12" font-weight="600">Save ~$${summary.savingsPer1kCallsUsd.toFixed(2)} per 1,000 calls</text>
  <line x1="${panelX + 16}" y1="${padT + 66}" x2="${panelX + panelW - 16}" y2="${padT + 66}" stroke="#1e293b" />
  ${catCards}

  <!-- Footer -->
  <text x="${width - 30}" y="${height - 22}" text-anchor="end" fill="#475569" font-size="11">source: ${escapeXml(meta.source)} · ${meta.totalRuns} runs · generated by overthink</text>
</svg>
`;
}

/**
 * Render a self-contained, interactive dark-theme HTML dashboard with zero external dependencies.
 * @param {object} analysis
 * @returns {string}
 */
export function renderHtml(analysis) {
  const svg = renderSvg(analysis);
  const routerConfig = buildRouterConfig(analysis);
  const routerJson = JSON.stringify(routerConfig, null, 2);
  const agentsMd = renderAgentsRoutingMd(analysis, routerConfig);
  const payloadJson = JSON.stringify(analysis)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>overthink — Reasoning-Effort Pareto Report</title>
  <style>
    :root {
      --bg: #070b14;
      --panel: #0f172a;
      --panel-2: #111c33;
      --border: #1e293b;
      --text: #e2e8f0;
      --muted: #94a3b8;
      --accent: #38bdf8;
      --green: #34d399;
      --rose: #fb7185;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: radial-gradient(circle at top left, #0f172a 0%, var(--bg) 52%);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
      line-height: 1.5;
      padding: 28px 20px 60px;
    }
    .wrap { max-width: 1160px; margin: 0 auto; }
    header { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; flex-wrap: wrap; margin-bottom: 24px; }
    h1 { margin: 0; font-size: 28px; font-weight: 800; letter-spacing: -0.02em; }
    h1 span { color: var(--accent); }
    .sub { color: var(--muted); font-size: 13px; margin-top: 4px; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 14px; margin-bottom: 22px; }
    .kpi { background: var(--panel); border: 1px solid var(--border); border-radius: 14px; padding: 18px; }
    .kpi-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); font-weight: 700; }
    .kpi-val { font-size: 30px; font-weight: 800; margin-top: 6px; letter-spacing: -0.02em; }
    .kpi-val.rose { color: var(--rose); }
    .kpi-val.green { color: var(--green); }
    .kpi-val.accent { color: var(--accent); }
    .kpi-note { font-size: 12px; color: var(--muted); margin-top: 4px; }
    .card { background: var(--panel); border: 1px solid var(--border); border-radius: 16px; padding: 18px; margin-bottom: 20px; }
    .chart-box svg { width: 100%; height: auto; display: block; border-radius: 12px; }
    .toolbar { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 14px; }
    .pills { display: flex; gap: 8px; flex-wrap: wrap; }
    button.pill {
      background: var(--panel-2);
      border: 1px solid var(--border);
      color: var(--muted);
      border-radius: 999px;
      padding: 6px 14px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    button.pill.active, button.pill:hover { color: #f8fafc; border-color: var(--accent); background: #0c233a; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { padding: 10px 10px; border-bottom: 1px solid var(--border); text-align: left; }
    th { font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); }
    td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
    .badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; }
    .badge.pareto { background: rgba(56, 189, 248, 0.14); color: var(--accent); }
    .badge.opt { background: rgba(52, 211, 153, 0.16); color: var(--green); }
    .badge.dom { background: rgba(148, 163, 184, 0.12); color: var(--muted); }
    .tabs { display: flex; gap: 8px; align-items: center; }
    pre {
      margin: 0;
      background: #070b14;
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 14px;
      overflow-x: auto;
      font-size: 12px;
      color: #cbd5e1;
      max-height: 360px;
    }
    .copy-btn {
      background: #0c233a;
      color: var(--accent);
      border: 1px solid rgba(56, 189, 248, 0.45);
      border-radius: 8px;
      padding: 6px 12px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    footer { text-align: center; color: var(--muted); font-size: 12px; margin-top: 24px; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>overthink<span>.</span></h1>
        <div class="sub">Reasoning-Effort Pareto Report · source: <strong>${escapeXml(analysis.meta.source)}</strong> · ${analysis.meta.totalRuns} runs · tolerance: ${(analysis.meta.tolerance * 100).toFixed(1)}%</div>
      </div>
      <div class="sub">Generated ${escapeXml(analysis.meta.generatedAt)}</div>
    </header>

    <section class="kpis">
      <div class="kpi">
        <div class="kpi-label">Overthinking Tax</div>
        <div class="kpi-val rose">${analysis.summary.overthinkingTaxPct.toFixed(1)}%</div>
        <div class="kpi-note">spend wasted vs. Pareto-optimal effort</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Savings / 1,000 Calls</div>
        <div class="kpi-val green">$${analysis.summary.savingsPer1kCallsUsd.toFixed(2)}</div>
        <div class="kpi-note">${fmtUsd(analysis.summary.avgBaselineCostUsd)} → ${fmtUsd(analysis.summary.avgOptimalCostUsd)} avg</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Quality Delta</div>
        <div class="kpi-val accent">${analysis.summary.qualityDelta >= 0 ? '+' : ''}${(analysis.summary.qualityDelta * 100).toFixed(2)}%</div>
        <div class="kpi-note">${fmtPct(analysis.summary.avgOptimalQuality)} optimal vs ${fmtPct(analysis.summary.avgBaselineQuality)} max</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Default Recommendation</div>
        <div class="kpi-val">${escapeXml(analysis.summary.recommendedOverall?.effort ?? '-')}</div>
        <div class="kpi-note">${escapeXml(analysis.summary.recommendedOverall?.model ?? '-')}</div>
      </div>
    </section>

    <section class="card chart-box">
      ${svg}
    </section>

    <section class="card">
      <div class="toolbar">
        <strong>Effort Breakdown</strong>
        <div class="pills" id="categoryPills"></div>
      </div>
      <div style="overflow-x:auto;">
        <table>
          <thead>
            <tr>
              <th>Model</th>
              <th>Category</th>
              <th>Effort</th>
              <th class="num">Quality</th>
              <th class="num">Avg Cost</th>
              <th class="num">Think Tok</th>
              <th class="num">Latency</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody id="rowsBody"></tbody>
        </table>
      </div>
    </section>

    <section class="card">
      <div class="toolbar">
        <div class="tabs">
          <button class="pill active" data-tab="router">router.json</button>
          <button class="pill" data-tab="agents">AGENTS.routing.md</button>
        </div>
        <button class="copy-btn" id="copyBtn">Copy snippet</button>
      </div>
      <pre id="snippetBox"></pre>
    </section>

    <footer>Built with <strong>overthink</strong> — zero-dependency Reasoning-Effort Pareto Meter.</footer>
  </div>

  <script>
    const ANALYSIS = ${payloadJson};
    const SNIPPETS = {
      router: ${JSON.stringify(routerJson)
        .replaceAll('<', '\\u003c')
        .replaceAll('>', '\\u003e')
        .replaceAll('&', '\\u0026')
        .replaceAll('\u2028', '\\u2028')
        .replaceAll('\u2029', '\\u2029')},
      agents: ${JSON.stringify(agentsMd)
        .replaceAll('<', '\\u003c')
        .replaceAll('>', '\\u003e')
        .replaceAll('&', '\\u0026')
        .replaceAll('\u2028', '\\u2028')
        .replaceAll('\u2029', '\\u2029')},
    };
    const effortOrder = ['none', 'low', 'medium', 'high', 'max'];
    let activeCategory = 'all';
    let activeTab = 'router';

    function fmtUsd(v) {
      if (v === 0) return '$0.0000';
      if (v < 0.001) return '$' + v.toFixed(5);
      if (v < 0.1) return '$' + v.toFixed(4);
      return '$' + v.toFixed(3);
    }

    function renderPills() {
      const wrap = document.getElementById('categoryPills');
      wrap.replaceChildren();
      const cats = ['all', ...ANALYSIS.meta.categories];
      cats.forEach((c) => {
        const btn = document.createElement('button');
        btn.className = 'pill ' + (c === activeCategory ? 'active' : '');
        btn.textContent = c;
        btn.onclick = () => {
          activeCategory = c;
          renderPills();
          renderTable();
        };
        wrap.appendChild(btn);
      });
    }

    function makeCell(text, className) {
      const td = document.createElement('td');
      if (className) td.className = className;
      td.textContent = text;
      return td;
    }

    function renderTable() {
      const body = document.getElementById('rowsBody');
      body.replaceChildren();
      const rows = activeCategory === 'all'
        ? ANALYSIS.overallFrontier
        : ANALYSIS.cells.filter((r) => r.category === activeCategory);

      const recLookup = new Set();
      if (activeCategory === 'all') {
        ANALYSIS.models.forEach((m) => recLookup.add(m.model + '|all|' + m.recommendedEffort));
      } else {
        const cat = ANALYSIS.categories.find((c) => c.category === activeCategory);
        if (cat) {
          cat.perModel.forEach((pm) => recLookup.add(pm.model + '|' + activeCategory + '|' + pm.recommendedEffort));
        }
      }

      const sorted = [...rows].sort((a, b) =>
        a.model.localeCompare(b.model) ||
        effortOrder.indexOf(a.effort) - effortOrder.indexOf(b.effort)
      );

      sorted.forEach((r) => {
        const tr = document.createElement('tr');
        tr.appendChild(makeCell(r.model));
        tr.appendChild(makeCell(r.category));

        const effortTd = document.createElement('td');
        const strong = document.createElement('strong');
        strong.textContent = r.effort;
        effortTd.appendChild(strong);
        tr.appendChild(effortTd);

        tr.appendChild(makeCell((r.avgScore * 100).toFixed(1) + '%', 'num'));
        tr.appendChild(makeCell(fmtUsd(r.avgCostUsd), 'num'));
        tr.appendChild(makeCell(String(r.avgThinkingTokens), 'num'));
        tr.appendChild(makeCell(r.avgLatencyMs + 'ms', 'num'));

        const statusTd = document.createElement('td');
        const badge = document.createElement('span');
        const key = r.model + '|' + r.category + '|' + r.effort;
        if (recLookup.has(key)) {
          badge.className = 'badge opt';
          badge.textContent = '★ optimal';
        } else if (r.isPareto) {
          badge.className = 'badge pareto';
          badge.textContent = 'Pareto';
        } else {
          badge.className = 'badge dom';
          badge.textContent = 'dominated';
        }
        statusTd.appendChild(badge);
        tr.appendChild(statusTd);

        body.appendChild(tr);
      });
    }

    function renderSnippet() {
      document.getElementById('snippetBox').textContent = SNIPPETS[activeTab];
    }

    document.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.onclick = () => {
        document.querySelectorAll('[data-tab]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        activeTab = btn.dataset.tab;
        renderSnippet();
      };
    });

    document.getElementById('copyBtn').onclick = async (e) => {
      try {
        await navigator.clipboard.writeText(SNIPPETS[activeTab]);
        e.target.textContent = 'Copied!';
        setTimeout(() => { e.target.textContent = 'Copy snippet'; }, 1400);
      } catch {
        e.target.textContent = 'Select & copy';
      }
    };

    renderPills();
    renderTable();
    renderSnippet();
  </script>
</body>
</html>
`;
}
