---
name: overthink
description: Measure the Overthinking Tax across reasoning effort levels (none, low, medium, high, max), find the Pareto-optimal effort per task category, and emit a drop-in router.json and AGENTS.routing.md policy.
---

# Overthink Skill

Use `overthink` whenever you need to tune LLM reasoning effort (`none`, `low`, `medium`, `high`, `max`) without blindly guessing or defaulting to `max`.

## When to Use

- Choosing default reasoning effort levels for classification, extraction, code edits, or hard reasoning.
- Auditing token spend wasted on thinking tokens that produce ~0% quality gain ("Overthinking Tax").
- Generating a `router.json` and `AGENTS.routing.md` policy from real benchmark JSONL runs.

## Commands

```bash
# Instant demo and artifacts
node bin/overthink.mjs --demo --svg pareto.svg --html report.html --emit-router ./routing

# Replay existing eval logs
node bin/overthink.mjs --mode replay --input path/to/runs.jsonl --tolerance 0.02 --emit-router ./routing

# Live benchmark against configured API keys
node bin/overthink.mjs --mode live --prompts path/to/prompts.jsonl --models gpt-5-mini --efforts none,low,medium,high
```

## Workflow

1. Run `overthink` against your prompt suite (or replay logs) with `--tolerance 0.02`.
2. Inspect the **Overthinking Tax** banner and per-category recommendations.
3. Commit the generated `AGENTS.routing.md` and `router.json` so downstream agents route easy tasks to `none`/`low` and reserve `high`/`max` for tasks that measurably benefit.
4. Escalate one effort level automatically when a deterministic verifier (tests, schema, compiler) fails.
