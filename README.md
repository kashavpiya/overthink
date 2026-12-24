# overthink

**Measure your Overthinking Tax.** Zero-dependency Reasoning-Effort Pareto Meter & Router Config Generator for Node 20+.

Most teams set reasoning effort to `high` or `max` everywhere—burning 60–90% of their token budget on classification, extraction, and routine edits that plateau at `none` or `low`.

`overthink` runs or replays prompts across reasoning effort levels (`none`, `low`, `medium`, `high`, `max`), plots the quality-vs-cost **Pareto frontier**, calculates your exact **Overthinking Tax**, and exports a drop-in routing config (`router.json` + `AGENTS.routing.md`).

- **Zero runtime dependencies** (pure Node 20+ ESM)
- **Instant demo mode** with no API key required
- **Replay mode** for your own JSONL eval logs
- **Live mode** for OpenAI (`reasoning_effort`), Anthropic (`thinking.budget_tokens`), and Gemini (`thinkingConfig.thinkingBudget`)
- **Shareable dark-theme SVG Pareto chart** + **self-contained interactive HTML dashboard**
- **Drop-in agent policy** (`router.json` + `AGENTS.routing.md`)

![overthink demo Pareto chart](examples/demo-pareto.svg)

## Quickstart

```bash
# Instant demo — terminal Pareto table + Overthinking Tax banner
npx overthink --demo

# Export SVG chart, interactive HTML report, and routing config
node bin/overthink.mjs --demo \
  --svg examples/demo-pareto.svg \
  --html examples/demo-report.html \
  --emit-router examples/router
```

## Modes

### 1. Demo (zero API key)
Runs a reproducible multi-model dataset (`gpt-5-mini`, `claude-sonnet-4-5`, `gemini-2.5-flash`) across `classification`, `extraction`, `code-edit`, and `hard-reasoning` categories.

```bash
node bin/overthink.mjs --demo
```

### 2. Replay (your own JSONL logs)
Re-score or aggregate an existing JSONL file. Records can include pre-computed `score`/`pass` or raw `output` + `evaluator`.

```bash
node bin/overthink.mjs --mode replay --input examples/sample-runs.jsonl --tolerance 0.02
```

### 3. Live (native `fetch`, no SDKs)
Runs a JSONL prompt suite across models and effort levels using environment API keys (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY` or `GOOGLE_API_KEY`).

```bash
OPENAI_API_KEY=... node bin/overthink.mjs \
  --mode live \
  --prompts examples/prompts.jsonl \
  --models gpt-5-mini \
  --efforts none,low,medium,high \
  --svg pareto.svg \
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
- `regex` — safe regular expression check (rejects oversized or nested-quantifier patterns)
- `json_valid` — strips optional markdown fences and validates JSON
- `json_keys` — validates JSON object and checks required keys (supports dot-paths, fractional score)

## Router Output

Passing `--emit-router <dir>` writes two files:

- `router.json` — structured routing table (`schema: "overthink/router/v1"`) with per-category recommended model/effort, expected quality, average cost, and savings vs. max effort.
- `AGENTS.routing.md` — concise policy snippet ready to drop into your repository or agent instructions.

## Development

```bash
npm test
npm run build:examples
```

## License

MIT © [Kashav Piya](LICENSE)
