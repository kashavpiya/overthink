# overthink

**Measure your Overthinking Tax.** Zero-dependency Reasoning-Effort Pareto Meter & Router Config Generator for Node 20+.

[![CI](https://github.com/kashavpiya/overthink/actions/workflows/ci.yml/badge.svg)](https://github.com/kashavpiya/overthink/actions/workflows/ci.yml)
[![Node 20+](https://img.shields.io/badge/node-%3E%3D20-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-blue)](package.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

Most teams leave reasoning effort on `high` or `max` everywhere — burning **60–90% of their output token bill** on classification, extraction, and routine edits that plateau at `none` or `low`.

`overthink` runs or replays prompts across reasoning effort levels (`none`, `low`, `medium`, `high`, `max`), plots the quality-vs-cost **Pareto frontier**, calculates your exact **Overthinking Tax**, and exports a drop-in routing config (`router.json` + `AGENTS.routing.md`).

![overthink demo Pareto chart](examples/demo-pareto.svg)

---

## Real Live Test: `gemini-3.5-flash-lite`

On a live 16-call sweep across classification, JSON extraction, code editing, and reasoning prompts, `gemini-3.5-flash-lite` hit **100% accuracy at every level** — while thinking tokens scaled dramatically:

| Effort | Gemini 3+ `thinkingLevel` | Avg Thinking Tokens | Quality | Latency |
| --- | --- | ---: | ---: | ---: |
| `none` | `minimal` | **0** | 100.0% | 2312ms |
| `low` | `low` | **73** | 100.0% | 1455ms |
| `medium` | `medium` | **131** | 100.0% | 1944ms |
| `high` | `high` | **249** | 100.0% | 1794ms |

If your prompts don't need extra reasoning depth, you're paying for 249 thinking tokens where 0–73 produce the same answer.

### OpenAI: `gpt-5.4-mini` (16 live calls)

On the same 4-category suite, `gpt-5.4-mini` scored **100%** at every effort level — flagging a **77.9% Overthinking Tax** when left on `high`:

| Effort | Avg Thinking Tokens | Quality | Avg Cost | Latency | Pareto |
| --- | ---: | ---: | ---: | ---: | :---: |
| `none` | **0** | 100.0% | `$0.00013` | 805ms | ★ OPT |
| `low` | **15** | 100.0% | `$0.00034` | 871ms | · |
| `medium` | **22** | 100.0% | `$0.00041` | 1101ms | · |
| `high` | **38** | 100.0% | `$0.00057` | 1099ms | · |

*Note: `gpt-5.4-mini` used the fallback `gpt-5` reference pricing in `DEFAULT_PRICING_PER_1M` during this run.*

### Anthropic: `claude-sonnet-4-6` (16 live calls)

All four effort levels scored **100%** on the same 4-category suite, with `none` running **26% faster** than `high` with zero thinking overhead:

| Effort | Avg Thinking Tokens | Quality | Latency | Pareto |
| --- | ---: | ---: | ---: | :---: |
| `none` | **0** | 100.0% | 808ms | ★ OPT |
| `low` | **3** | 100.0% | 1115ms | · |
| `medium` | **7** | 100.0% | 1132ms | · |
| `high` | **6** | 100.0% | 1095ms | · |

*All three providers (Gemini, OpenAI, and Anthropic) are live-verified end-to-end.*

---

## Features

- **Zero runtime dependencies** — pure Node 20+ ESM, no SDKs required
- **Instant demo mode** — generate a shareable Pareto chart with zero API key
- **Replay mode** — analyze and re-score your own JSONL eval logs
- **Live multi-provider mode** — OpenAI (`reasoning_effort`), Anthropic (`thinking.budget_tokens`), Gemini 2.x (`thinkingBudget`), and Gemini 3+ (`thinkingLevel`)
- **Shareable dark-theme SVG Pareto chart** (`--svg`) + **interactive HTML dashboard** (`--html`)
- **Drop-in routing policy** (`--emit-router`) — outputs `router.json` + `AGENTS.routing.md`
- **Agent-ready** companion [`SKILL.md`](SKILL.md)

## Quickstart

### 1. Instant demo (zero API key)

```bash
git clone https://github.com/kashavpiya/overthink.git
cd overthink
node bin/overthink.mjs --demo \
  --svg examples/demo-pareto.svg \
  --html examples/demo-report.html \
  --emit-router examples/router
```

Runs a reproducible multi-model dataset (`gpt-5-mini`, `claude-sonnet-4-5`, `gemini-2.5-flash`) across `classification`, `extraction`, `code-edit`, and `hard-reasoning` categories — surfacing a **59.4% Overthinking Tax**.

### 2. Replay your own JSONL logs

```bash
node bin/overthink.mjs --mode replay --input examples/sample-runs.jsonl --tolerance 0.02
```

Records can include pre-computed `score`/`pass` or raw `output` + a deterministic `evaluator`.

### 3. Live sweep (OpenAI, Anthropic, Gemini)

```bash
export GEMINI_API_KEY="..."   # or OPENAI_API_KEY / ANTHROPIC_API_KEY
node bin/overthink.mjs \
  --mode live \
  --prompts examples/prompts.jsonl \
  --models gemini-3.5-flash-lite \
  --efforts none,low,medium,high \
  --svg pareto.svg \
  --html report.html \
  --emit-router ./routing
```

## CLI Flags

| Flag | Description | Default |
| :--- | :--- | :--- |
| `--demo` | Run with built-in multi-model demo dataset | default if no input |
| `--mode <demo\|replay\|live>` | Explicit execution mode | inferred |
| `--input <file.jsonl>` | Replay mode input JSONL file | — |
| `--prompts <file.jsonl>` | Live mode prompt suite JSONL file | — |
| `--tolerance <num>` | Max acceptable quality drop from best score (`0..1`) | `0.02` |
| `--models <m1,m2>` | Live mode comma-separated model IDs | auto from env keys |
| `--efforts <e1,e2>` | Live mode efforts (`none,low,medium,high,max`) | `none,low,medium,high` |
| `--svg <path>` | Write shareable dark-theme SVG Pareto chart | — |
| `--html <path>` | Write self-contained interactive HTML dashboard | — |
| `--emit-router <dir>` | Write `router.json` and `AGENTS.routing.md` | — |
| `--json` | Emit full machine-readable JSON analysis to stdout | `false` |
| `--no-color` | Disable ANSI colors | `false` |
| `--help`, `-h` | Show help | — |
| `--version`, `-v` | Show version | — |

## Deterministic Evaluators

Used in both `replay` and `live` modes (`src/evaluators.mjs`):

- `exact` — trimmed string equality (case-insensitive by default)
- `contains` — checks one or more required substrings (fractional score)
- `regex` — safe regular expression check (length-limited, rejects nested-quantifier ReDoS patterns)
- `json_valid` — strips optional markdown fences and validates JSON
- `json_keys` — validates JSON object and checks required keys (supports dot-paths, fractional score)

## Router Output

Passing `--emit-router <dir>` writes two files:

- `router.json` — structured routing table (`schema: "overthink/router/v1"`) with per-category recommended model/effort, expected quality, average cost, and savings vs. max effort.
- `AGENTS.routing.md` — concise policy snippet ready to drop into your repository or agent instructions.

## Security Design

- **Zero dependencies** — no third-party runtime supply chain.
- **No shell execution** — zero `exec` / `execSync` / `eval` calls anywhere.
- **XSS-safe SVG & HTML** — all dynamic text is XML/HTML-escaped; embedded `<script>` JSON escapes `<`, `>`, `&`, `\u2028`, `\u2029`.
- **ReDoS-guarded regex evaluator** — enforces pattern length caps, flag validation, and rejects nested quantifiers.
- **Header-based auth** — API keys are sent via HTTP headers (`Authorization` / `x-api-key` / `x-goog-api-key`), never in query URLs.

## Contributing & Development

```bash
npm test
npm run build:examples
```

PRs welcome for additional provider adapters, updated model pricing tables, and real-world Pareto sweep benchmarks.

## Prior Art & Inspiration

`overthink` is original, zero-dependency code written from scratch. It pairs with my related research work and builds on the conversation started by earlier reasoning-effort benchmarking projects:

- [`kashavpiya/clarity-reasoning-effort`](https://github.com/kashavpiya/clarity-reasoning-effort) — companion paper code and data for *"Overthinking Hurts Most When Humans Disagree"*, studying reasoning effort vs. annotator agreement in subjective LLM classification.
- [`au-clan/ReasonBench`](https://github.com/au-clan/ReasonBench) — controlled multi-run LLM reasoning benchmark that helped highlight cost-vs-quality decoupling at higher reasoning effort.
- [`aws-samples/sample-agent-cost-bench`](https://github.com/aws-samples/sample-agent-cost-bench) — cost, quality, and duration benchmarking for AI coding assistant CLIs.

`overthink` focuses on a lighter-weight developer loop: a single zero-dependency command that measures your **Overthinking Tax**, renders a shareable SVG Pareto chart, and emits a drop-in routing config (`router.json` + `AGENTS.routing.md`).

## License

MIT © 2026 [Kashav Piya](LICENSE)
