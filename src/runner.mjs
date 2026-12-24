/**
 * Benchmark runners for `overthink`:
 *  - demo:   built-in deterministic multi-model dataset (no API key needed)
 *  - replay: load JSONL run logs (optionally re-scoring with deterministic evaluators)
 *  - live:   call OpenAI, Anthropic, and Gemini APIs via native fetch
 * Zero dependencies.
 */

import { readFile } from 'node:fs/promises';
import { evaluate } from './evaluators.mjs';
import { EFFORT_ORDER, round } from './pareto.mjs';

/**
 * Reference pricing in USD per 1M tokens (input / output & thinking).
 * Used as fallback when a replay record omits explicit cost, and for live runs.
 */
export const DEFAULT_PRICING_PER_1M = Object.freeze({
  'gpt-5-mini': { input: 0.25, output: 2.0 },
  'gpt-5': { input: 1.25, output: 10.0 },
  'o4-mini': { input: 1.1, output: 4.4 },
  'claude-sonnet-4-5': { input: 3.0, output: 15.0 },
  'claude-haiku-4-5': { input: 1.0, output: 5.0 },
  'gemini-2.5-flash': { input: 0.3, output: 2.5 },
  'gemini-2.5-pro': { input: 1.25, output: 10.0 },
  'gemini-3.1-flash-lite': { input: 0.1, output: 0.4 },
  'gemini-3.5-flash-lite': { input: 0.15, output: 0.6 },
  'gemini-3.5-flash': { input: 0.3, output: 2.5 },
});

/**
 * Estimate USD cost from token counts and model pricing.
 * @param {string} model
 * @param {number} inputTokens
 * @param {number} outputTokens
 * @param {number} [thinkingTokens=0]
 * @returns {number}
 */
export function estimateCostUsd(model, inputTokens, outputTokens, thinkingTokens = 0) {
  const pricing = lookupPricing(model);
  if (!pricing) return 0;
  const billedOutput = outputTokens + thinkingTokens;
  return round(
    (inputTokens * pricing.input + billedOutput * pricing.output) / 1_000_000,
    6
  );
}

function lookupPricing(model) {
  if (!model) return null;
  if (DEFAULT_PRICING_PER_1M[model]) return DEFAULT_PRICING_PER_1M[model];
  const lower = String(model).toLowerCase();
  for (const [key, value] of Object.entries(DEFAULT_PRICING_PER_1M)) {
    if (lower.startsWith(key)) return value;
  }
  return null;
}

/**
 * Parse a JSONL file into an array of objects, skipping blank lines.
 * @param {string} filePath
 * @returns {Promise<Array<object>>}
 */
export async function loadJsonl(filePath) {
  const raw = await readFile(filePath, 'utf8');
  const lines = raw.split(/\r?\n/);
  const rows = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('#')) continue;
    try {
      rows.push(JSON.parse(line));
    } catch (err) {
      throw new Error(`Invalid JSON on line ${i + 1} of ${filePath}: ${err.message}`);
    }
  }
  return rows;
}

/**
 * Deterministic PRNG (Mulberry32) so demo mode output is reproducible and crisp.
 * @param {number} seed
 * @returns {() => number}
 */
function createRng(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generate a realistic, reproducible multi-model benchmark dataset across
 * 4 task categories and all 5 reasoning effort levels.
 *
 * Illustrates the core Overthinking Tax insight:
 *  - `classification` saturates at `none`/`low`
 *  - `extraction` saturates at `low`
 *  - `code-edit` saturates at `medium`
 *  - `hard-reasoning` meaningfully benefits from `high`/`max`
 *
 * @returns {Array<object>}
 */
export function generateDemoRuns() {
  const rng = createRng(42077);
  const promptsPerCategory = 20;

  const modelProfiles = {
    'gpt-5-mini': {
      inputPrice: 0.25,
      outputPrice: 2.0,
      baseLatencyMs: 360,
      baseThinking: { none: 0, low: 210, medium: 760, high: 2400, max: 6200 },
      latencyPerThinkTok: 0.72,
      // Quality curve (0..1) per category × effort
      accuracy: {
        classification: { none: 0.94, low: 0.95, medium: 0.95, high: 0.95, max: 0.95 },
        extraction: { none: 0.85, low: 0.94, medium: 0.95, high: 0.95, max: 0.95 },
        'code-edit': { none: 0.62, low: 0.78, medium: 0.90, high: 0.91, max: 0.91 },
        'hard-reasoning': { none: 0.34, low: 0.56, medium: 0.74, high: 0.86, max: 0.89 },
      },
    },
    'claude-sonnet-4-5': {
      inputPrice: 3.0,
      outputPrice: 15.0,
      baseLatencyMs: 520,
      baseThinking: { none: 0, low: 320, medium: 1120, high: 3600, max: 8800 },
      latencyPerThinkTok: 0.95,
      accuracy: {
        classification: { none: 0.96, low: 0.96, medium: 0.97, high: 0.97, max: 0.97 },
        extraction: { none: 0.89, low: 0.96, medium: 0.97, high: 0.97, max: 0.97 },
        'code-edit': { none: 0.74, low: 0.86, medium: 0.95, high: 0.96, max: 0.96 },
        'hard-reasoning': { none: 0.45, low: 0.66, medium: 0.82, high: 0.92, max: 0.94 },
      },
    },
    'gemini-2.5-flash': {
      inputPrice: 0.3,
      outputPrice: 2.5,
      baseLatencyMs: 290,
      baseThinking: { none: 0, low: 250, medium: 880, high: 2700, max: 6900 },
      latencyPerThinkTok: 0.58,
      accuracy: {
        classification: { none: 0.93, low: 0.94, medium: 0.94, high: 0.94, max: 0.94 },
        extraction: { none: 0.84, low: 0.93, medium: 0.94, high: 0.94, max: 0.94 },
        'code-edit': { none: 0.58, low: 0.75, medium: 0.88, high: 0.89, max: 0.90 },
        'hard-reasoning': { none: 0.32, low: 0.54, medium: 0.72, high: 0.84, max: 0.87 },
      },
    },
  };

  const categoryBaseTokens = {
    classification: { input: 220, output: 18, thinkMult: 0.65 },
    extraction: { input: 540, output: 95, thinkMult: 0.85 },
    'code-edit': { input: 1180, output: 280, thinkMult: 1.15 },
    'hard-reasoning': { input: 680, output: 320, thinkMult: 1.55 },
  };

  const runs = [];

  for (const [model, profile] of Object.entries(modelProfiles)) {
    for (const [category, tokens] of Object.entries(categoryBaseTokens)) {
      for (const effort of EFFORT_ORDER) {
        const targetAcc = profile.accuracy[category][effort];
        // Spread passes evenly to hit targetAcc cleanly with slight deterministic jitter
        const passTarget = Math.round(targetAcc * promptsPerCategory);

        for (let i = 0; i < promptsPerCategory; i++) {
          const jitter = 0.88 + rng() * 0.24;
          const inputTokens = Math.round(tokens.input * (0.9 + rng() * 0.2));
          const outputTokens = Math.round(tokens.output * (0.9 + rng() * 0.2));
          const thinkingTokens =
            effort === 'none'
              ? 0
              : Math.round(profile.baseThinking[effort] * tokens.thinkMult * jitter);
          const costUsd = round(
            (inputTokens * profile.inputPrice +
              (outputTokens + thinkingTokens) * profile.outputPrice) /
              1_000_000,
            6
          );
          const latencyMs = Math.round(
            profile.baseLatencyMs * (0.85 + rng() * 0.3) +
              thinkingTokens * profile.latencyPerThinkTok
          );
          const pass = i < passTarget;
          const score = pass ? 1 : 0;

          runs.push({
            id: `${category}-${i + 1}`,
            model,
            category,
            effort,
            pass,
            score,
            inputTokens,
            outputTokens,
            thinkingTokens,
            costUsd,
            latencyMs,
          });
        }
      }
    }
  }

  return runs;
}

/**
 * Replay mode: load JSONL run records from disk, evaluating any record that provides
 * `output` + `evaluator` without an explicit `score`.
 *
 * @param {string} inputPath
 * @returns {Promise<Array<object>>}
 */
export async function replayRuns(inputPath) {
  const rows = await loadJsonl(inputPath);
  return rows.map((row, idx) => {
    let score = row.score;
    let pass = row.pass;
    let reason = row.reason;

    if (score === undefined && row.evaluator && row.output !== undefined) {
      const result = evaluate(row.output, row.evaluator);
      score = result.score;
      pass = result.pass;
      reason = result.reason;
    } else if (score === undefined && pass !== undefined) {
      score = pass ? 1 : 0;
    } else if (score !== undefined && pass === undefined) {
      pass = Number(score) >= 1;
    } else if (score === undefined && pass === undefined) {
      throw new Error(
        `Run record at index ${idx} must include "score", "pass", or both "output" and "evaluator".`
      );
    }

    const inputTokens = Number(row.inputTokens ?? row.input_tokens ?? 0);
    const outputTokens = Number(row.outputTokens ?? row.output_tokens ?? 0);
    const thinkingTokens = Number(row.thinkingTokens ?? row.thinking_tokens ?? 0);

    let costUsd = row.costUsd ?? row.cost_usd ?? row.cost;
    if (costUsd === undefined) {
      costUsd = estimateCostUsd(row.model, inputTokens, outputTokens, thinkingTokens);
    }

    return {
      id: row.id ?? `run-${idx + 1}`,
      model: row.model ?? 'unknown-model',
      category: row.category ?? 'general',
      effort: String(row.effort ?? 'medium').toLowerCase(),
      pass: Boolean(pass),
      score: Number(score),
      reason,
      inputTokens,
      outputTokens,
      thinkingTokens,
      costUsd: Number(costUsd),
      latencyMs: Number(row.latencyMs ?? row.latency_ms ?? 0),
    };
  });
}

/**
 * Infer provider from model ID.
 * @param {string} model
 * @returns {'openai'|'anthropic'|'gemini'}
 */
export function detectProvider(model) {
  const m = String(model).toLowerCase();
  if (m.includes('claude')) return 'anthropic';
  if (m.includes('gemini')) return 'gemini';
  return 'openai';
}

const ANTHROPIC_BUDGET = Object.freeze({
  none: 0,
  low: 1024,
  medium: 4096,
  high: 10240,
  max: 24576,
});

const GEMINI_BUDGET = Object.freeze({
  none: 0,
  low: 1024,
  medium: 4096,
  high: 12288,
  max: 24576,
});

/**
 * Call OpenAI Chat Completions API with `reasoning_effort`.
 */
async function callOpenAI({ model, prompt, effort, apiKey }) {
  const body = {
    model,
    messages: [{ role: 'user', content: prompt }],
  };
  if (effort !== 'none') {
    body.reasoning_effort = effort === 'max' ? 'high' : effort;
  }

  const start = Date.now();
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });
  const latencyMs = Date.now() - start;

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI API error (${res.status}): ${errText.slice(0, 300)}`);
  }

  const data = await res.json();
  const text = data.choices?.[0]?.message?.content ?? '';
  const usage = data.usage ?? {};
  const inputTokens = usage.prompt_tokens ?? 0;
  const outputTokens = usage.completion_tokens ?? 0;
  const thinkingTokens = usage.completion_tokens_details?.reasoning_tokens ?? 0;
  const billedOutput = Math.max(0, outputTokens - thinkingTokens);

  return {
    text,
    inputTokens,
    outputTokens: billedOutput,
    thinkingTokens,
    latencyMs,
    costUsd: estimateCostUsd(model, inputTokens, billedOutput, thinkingTokens),
  };
}

/**
 * Call Anthropic Messages API with extended thinking budget.
 */
async function callAnthropic({ model, prompt, effort, apiKey }) {
  const budget = ANTHROPIC_BUDGET[effort] ?? 4096;
  const maxTokens = Math.max(1024, budget > 0 ? budget + 2048 : 2048);
  const body = {
    model,
    max_tokens: maxTokens,
    messages: [{ role: 'user', content: prompt }],
  };
  if (budget > 0) {
    body.thinking = { type: 'enabled', budget_tokens: budget };
  }

  const start = Date.now();
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify(body),
  });
  const latencyMs = Date.now() - start;

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Anthropic API error (${res.status}): ${errText.slice(0, 300)}`);
  }

  const data = await res.json();
  const blocks = Array.isArray(data.content) ? data.content : [];
  const text = blocks
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');
  const usage = data.usage ?? {};
  const inputTokens = usage.input_tokens ?? 0;
  const outputTokens = usage.output_tokens ?? 0;
  const thinkingChars = blocks
    .filter((b) => b.type === 'thinking')
    .map((b) => b.thinking ?? '')
    .join('').length;
  const thinkingTokens = Math.round(thinkingChars / 4);

  return {
    text,
    inputTokens,
    outputTokens,
    thinkingTokens,
    latencyMs,
    costUsd: estimateCostUsd(model, inputTokens, outputTokens, thinkingTokens),
  };
}

const GEMINI_THINKING_LEVEL = {
  none: 'minimal',
  low: 'low',
  medium: 'medium',
  high: 'high',
  max: 'high',
};

/**
 * Call Gemini generateContent API using `thinkingLevel` (Gemini 3+)
 * or `thinkingBudget` (Gemini 2.x).
 */
async function callGemini({ model, prompt, effort, apiKey }) {
  const isGemini3Plus = /^gemini-3/i.test(model);
  const thinkingConfig = isGemini3Plus
    ? { thinkingLevel: GEMINI_THINKING_LEVEL[effort] ?? 'medium' }
    : { thinkingBudget: GEMINI_BUDGET[effort] ?? 4096 };
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;
  const body = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { thinkingConfig },
  };

  const start = Date.now();
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify(body),
  });
  const latencyMs = Date.now() - start;

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 300)}`);
  }

  const data = await res.json();
  const parts = data.candidates?.[0]?.content?.parts ?? [];
  const text = parts
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('');
  const usage = data.usageMetadata ?? {};
  const inputTokens = usage.promptTokenCount ?? 0;
  const outputTokens = usage.candidatesTokenCount ?? 0;
  const thinkingTokens = usage.thoughtsTokenCount ?? 0;

  return {
    text,
    inputTokens,
    outputTokens,
    thinkingTokens,
    latencyMs,
    costUsd: estimateCostUsd(model, inputTokens, outputTokens, thinkingTokens),
  };
}

/**
 * Live mode: execute a JSONL prompt suite across specified models and reasoning efforts.
 *
 * @param {object} options
 * @param {string} options.promptsPath
 * @param {string[]} [options.models]
 * @param {string[]} [options.efforts]
 * @param {object} [options.env=process.env]
 * @param {(event: object) => void} [options.onProgress]
 * @returns {Promise<Array<object>>}
 */
export async function runLive(options) {
  const { promptsPath, env = process.env, onProgress } = options;
  if (!promptsPath) {
    throw new Error('Live mode requires --prompts <file.jsonl>.');
  }

  const prompts = await loadJsonl(promptsPath);
  if (prompts.length === 0) {
    throw new Error(`Prompts file ${promptsPath} is empty.`);
  }

  const efforts = options.efforts?.length ? options.efforts : ['none', 'low', 'medium', 'high'];

  let models = options.models?.length ? options.models : [];
  if (models.length === 0) {
    if (env.OPENAI_API_KEY) models.push('gpt-5-mini');
    if (env.ANTHROPIC_API_KEY) models.push('claude-sonnet-4-5');
    if (env.GEMINI_API_KEY || env.GOOGLE_API_KEY) models.push('gemini-2.5-flash');
  }

  if (models.length === 0) {
    throw new Error(
      'Live mode requires at least one provider API key in the environment (OPENAI_API_KEY, ANTHROPIC_API_KEY, or GEMINI_API_KEY).'
    );
  }

  const runs = [];
  for (const model of models) {
    const provider = detectProvider(model);
    const apiKey =
      provider === 'openai'
        ? env.OPENAI_API_KEY
        : provider === 'anthropic'
          ? env.ANTHROPIC_API_KEY
          : env.GEMINI_API_KEY || env.GOOGLE_API_KEY;

    if (!apiKey) {
      throw new Error(`Missing API key for provider "${provider}" (model: ${model}).`);
    }

    for (const item of prompts) {
      for (const effort of efforts) {
        const call =
          provider === 'openai'
            ? callOpenAI
            : provider === 'anthropic'
              ? callAnthropic
              : callGemini;

        const result = await call({ model, prompt: item.prompt, effort, apiKey });
        const evalResult = item.evaluator
          ? evaluate(result.text, item.evaluator)
          : { pass: result.text.trim().length > 0, score: result.text.trim().length > 0 ? 1 : 0, reason: 'Non-empty output' };

        const record = {
          id: item.id,
          model,
          category: item.category ?? 'general',
          effort,
          pass: evalResult.pass,
          score: evalResult.score,
          reason: evalResult.reason,
          inputTokens: result.inputTokens,
          outputTokens: result.outputTokens,
          thinkingTokens: result.thinkingTokens,
          costUsd: result.costUsd,
          latencyMs: result.latencyMs,
          output: result.text,
        };

        runs.push(record);
        if (typeof onProgress === 'function') {
          onProgress(record);
        }
      }
    }
  }

  return runs;
}
