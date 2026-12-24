import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { evaluate } from '../src/evaluators.mjs';
import { analyzeRuns, computeParetoFrontier, recommendWithinTolerance } from '../src/pareto.mjs';
import { generateDemoRuns, replayRuns, detectProvider } from '../src/runner.mjs';
import { buildRouterConfig, emitRouter, renderAgentsRoutingMd } from '../src/router.mjs';
import { renderHtml, renderSvg, renderTerminal } from '../src/report.mjs';

const execFileAsync = promisify(execFile);
const BIN_PATH = resolve('bin/overthink.mjs');

test('evaluators: exact, contains, regex, json_valid, json_keys', () => {
  assert.equal(evaluate('  Positive ', { type: 'exact', expected: 'positive' }).pass, true);
  assert.equal(evaluate('Positive', { type: 'exact', expected: 'positive', caseSensitive: true }).pass, false);

  const partial = evaluate('alpha and gamma', { type: 'contains', expected: ['alpha', 'beta'] });
  assert.equal(partial.pass, false);
  assert.equal(partial.score, 0.5);

  assert.equal(evaluate('answer is 42', { type: 'regex', pattern: '\\b42\\b' }).pass, true);
  assert.equal(evaluate('```json\n{"a":1,"b":{"c":2}}\n```', { type: 'json_valid' }).pass, true);
  assert.equal(evaluate('not json', { type: 'json_valid' }).pass, false);

  const keys = evaluate('{"a":1,"b":{"c":2}}', { type: 'json_keys', keys: ['a', 'b.c', 'missing'] });
  assert.equal(keys.pass, false);
  assert.ok(Math.abs(keys.score - 2 / 3) < 1e-6);
});

test('evaluators: rejects unsafe nested-quantifier regex and oversized patterns', () => {
  assert.throws(() => evaluate('aaaa', { type: 'regex', pattern: '(a+)+' }), /nested-quantifier/);
  assert.throws(() => evaluate('a', { type: 'regex', pattern: 'a'.repeat(501) }), /maximum allowed length/);
  assert.throws(() => evaluate('a', { type: 'regex', pattern: 'a', flags: 'xyz' }), /Invalid regex flags/);
});

test('pareto frontier and tolerance recommendation', () => {
  const points = [
    { effort: 'none', effortRank: 0, avgScore: 0.94, avgCostUsd: 0.001 },
    { effort: 'low', effortRank: 1, avgScore: 0.95, avgCostUsd: 0.002 },
    { effort: 'high', effortRank: 3, avgScore: 0.945, avgCostUsd: 0.01 }, // dominated by low
    { effort: 'max', effortRank: 4, avgScore: 0.955, avgCostUsd: 0.025 },
  ];

  const frontier = computeParetoFrontier(points);
  const byEffort = Object.fromEntries(frontier.map((p) => [p.effort, p]));
  assert.equal(byEffort.none.isPareto, true);
  assert.equal(byEffort.low.isPareto, true);
  assert.equal(byEffort.high.isPareto, false);
  assert.equal(byEffort.max.isPareto, true);

  assert.equal(recommendWithinTolerance(frontier, 0.02).effort, 'none');
  assert.equal(recommendWithinTolerance(frontier, 0.005).effort, 'low');
  assert.equal(recommendWithinTolerance(frontier, 0).effort, 'max');
});

test('demo dataset analysis shows meaningful Overthinking Tax and category spread', () => {
  const runs = generateDemoRuns();
  assert.ok(runs.length > 500);

  const analysis = analyzeRuns(runs, { tolerance: 0.02, source: 'demo' });
  assert.equal(analysis.meta.models.length, 3);
  assert.equal(analysis.meta.categories.length, 4);
  assert.ok(analysis.summary.overthinkingTaxPct > 40, `Expected tax > 40%, got ${analysis.summary.overthinkingTaxPct}`);

  const byCat = Object.fromEntries(analysis.categories.map((c) => [c.category, c]));
  assert.ok(['none', 'low'].includes(byCat.classification.recommendedEffort));
  assert.ok(['high', 'max'].includes(byCat['hard-reasoning'].recommendedEffort));
});

test('replay mode loads and scores examples/sample-runs.jsonl', async () => {
  const runs = await replayRuns(resolve('examples/sample-runs.jsonl'));
  assert.equal(runs.length, 13);
  const analysis = analyzeRuns(runs, { tolerance: 0.02, source: 'replay' });
  assert.ok(analysis.summary.overthinkingTaxPct > 50);
  assert.equal(detectProvider('gpt-5-mini'), 'openai');
  assert.equal(detectProvider('claude-sonnet-4-5'), 'anthropic');
  assert.equal(detectProvider('gemini-2.5-flash'), 'gemini');
});

test('router emission writes valid router.json and AGENTS.routing.md', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'overthink-router-'));
  try {
    const analysis = analyzeRuns(generateDemoRuns(), { tolerance: 0.02, source: 'demo' });
    const result = await emitRouter(analysis, dir);
    const parsed = JSON.parse(await readFile(result.routerJsonPath, 'utf8'));
    const md = await readFile(result.agentsMdPath, 'utf8');

    assert.equal(parsed.schema, 'overthink/router/v1');
    assert.ok(parsed.rules.classification);
    assert.ok(md.includes('Overthinking Tax'));
    assert.equal(typeof buildRouterConfig(analysis).defaultEffort, 'string');
    assert.ok(renderAgentsRoutingMd(analysis).includes('## Guardrails'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('reports escape untrusted HTML/SVG/script payloads (XSS safety)', () => {
  const xssModel = '<script>alert("x")</script>';
  const xssCategory = 'cat" onmouseover="alert(1)';
  const maliciousRuns = [
    { model: xssModel, category: xssCategory, effort: 'none', score: 0.9, costUsd: 0.001, latencyMs: 100 },
    { model: xssModel, category: xssCategory, effort: 'max', score: 0.91, costUsd: 0.02, latencyMs: 900 },
  ];
  const analysis = analyzeRuns(maliciousRuns, { source: 'replay' });

  const svg = renderSvg(analysis);
  assert.ok(!svg.includes('<script>alert'));
  assert.ok(svg.includes('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'));
  assert.ok(!svg.includes('onmouseover="alert(1)"'));

  const html = renderHtml(analysis);
  assert.ok(!html.includes('<script>alert("x")</script>'));
  assert.ok(html.includes('\\u003cscript\\u003e'));
  assert.ok(!html.includes('innerHTML'));

  const term = renderTerminal(analysis, { color: false });
  assert.ok(term.includes('OVERTHINKING TAX'));
});

test('CLI executes end-to-end with --demo --json and artifact flags', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'overthink-cli-'));
  try {
    const svgPath = join(dir, 'chart.svg');
    const htmlPath = join(dir, 'report.html');
    const routerDir = join(dir, 'router');

    const { stdout } = await execFileAsync(process.execPath, [
      BIN_PATH,
      '--demo',
      '--json',
      '--svg',
      svgPath,
      '--html',
      htmlPath,
      '--emit-router',
      routerDir,
    ]);

    const parsed = JSON.parse(stdout);
    assert.equal(parsed.meta.source, 'demo');
    assert.ok((await readFile(svgPath, 'utf8')).startsWith('<svg'));
    assert.ok((await readFile(htmlPath, 'utf8')).startsWith('<!doctype html>'));
    assert.ok((await readFile(join(routerDir, 'router.json'), 'utf8')).includes('overthink/router/v1'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
