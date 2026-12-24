#!/usr/bin/env node
/**
 * overthink — Reasoning-Effort Pareto Meter & Router Config Generator
 * Zero-dependency Node 20+ ESM CLI.
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeRuns, EFFORT_ORDER } from '../src/pareto.mjs';
import { generateDemoRuns, replayRuns, runLive } from '../src/runner.mjs';
import { emitRouter } from '../src/router.mjs';
import { renderHtml, renderSvg, renderTerminal } from '../src/report.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PKG_PATH = resolve(__dirname, '../package.json');

const HELP_TEXT = `
overthink — Reasoning-Effort Pareto Meter & Router Config Generator

Usage:
  overthink [options]

Modes:
  --demo                    Run with built-in multi-model demo dataset (default if no input given)
  --mode <demo|replay|live> Explicit run mode
  --input <file.jsonl>      Replay mode: path to JSONL run results
  --prompts <file.jsonl>    Live mode: path to JSONL prompt suite

Options:
  --tolerance <num>         Max acceptable quality drop vs best observed (default: 0.02)
  --models <m1,m2>          Live mode: comma-separated model IDs
  --efforts <e1,e2>         Live mode: comma-separated efforts (${EFFORT_ORDER.join(',')})
  --svg <path>              Write shareable dark-theme SVG Pareto chart
  --html <path>             Write self-contained interactive HTML dashboard
  --emit-router <dir>       Write router.json and AGENTS.routing.md to <dir>
  --json                    Print machine-readable analysis JSON to stdout
  --no-color                Disable ANSI colors in terminal output
  --help, -h                Show this help message
  --version, -v             Show version

Examples:
  overthink --demo
  overthink --demo --svg pareto.svg --html report.html --emit-router ./routing
  overthink --mode replay --input examples/sample-runs.jsonl --tolerance 0.03
  overthink --mode live --prompts examples/prompts.jsonl --models gpt-5-mini --efforts none,low,medium,high
`;

/**
 * Parse CLI arguments without external dependencies.
 * @param {string[]} argv
 */
function parseArgs(argv) {
  const opts = {
    mode: null,
    input: null,
    prompts: null,
    tolerance: 0.02,
    svg: null,
    html: null,
    emitRouter: null,
    json: false,
    demo: false,
    color: true,
    models: [],
    efforts: [],
    help: false,
    version: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) {
        throw new Error(`Missing value for flag ${arg}`);
      }
      return argv[++i];
    };

    switch (arg) {
      case '--help':
      case '-h':
        opts.help = true;
        break;
      case '--version':
      case '-v':
        opts.version = true;
        break;
      case '--demo':
        opts.demo = true;
        opts.mode = 'demo';
        break;
      case '--mode':
        opts.mode = next().toLowerCase();
        break;
      case '--input':
        opts.input = next();
        break;
      case '--prompts':
        opts.prompts = next();
        break;
      case '--tolerance': {
        const val = Number(next());
        if (!Number.isFinite(val) || val < 0 || val > 1) {
          throw new Error('--tolerance must be a number between 0 and 1 (e.g. 0.02).');
        }
        opts.tolerance = val;
        break;
      }
      case '--svg':
        opts.svg = next();
        break;
      case '--html':
        opts.html = next();
        break;
      case '--emit-router':
        opts.emitRouter = next();
        break;
      case '--models':
        opts.models = next()
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        break;
      case '--efforts':
        opts.efforts = next()
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean);
        break;
      case '--json':
        opts.json = true;
        break;
      case '--no-color':
        opts.color = false;
        break;
      default:
        throw new Error(`Unknown option: ${arg}. Run with --help for usage.`);
    }
  }

  if (!opts.mode) {
    if (opts.input) opts.mode = 'replay';
    else if (opts.prompts) opts.mode = 'live';
    else opts.mode = 'demo';
  }

  if (!['demo', 'replay', 'live'].includes(opts.mode)) {
    throw new Error(`Invalid --mode "${opts.mode}". Expected: demo, replay, or live.`);
  }

  return opts;
}

async function writeTextFile(filePath, contents) {
  const abs = resolve(filePath);
  await mkdir(dirname(abs), { recursive: true });
  await writeFile(abs, contents, 'utf8');
  return abs;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));

  if (opts.help) {
    process.stdout.write(HELP_TEXT.trimStart() + '\n');
    return;
  }

  if (opts.version) {
    const pkg = JSON.parse(await readFile(PKG_PATH, 'utf8'));
    process.stdout.write(`${pkg.version}\n`);
    return;
  }

  let runs;
  if (opts.mode === 'demo') {
    runs = generateDemoRuns();
  } else if (opts.mode === 'replay') {
    if (!opts.input) {
      throw new Error('Replay mode requires --input <file.jsonl>.');
    }
    runs = await replayRuns(resolve(opts.input));
  } else {
    runs = await runLive({
      promptsPath: opts.prompts ? resolve(opts.prompts) : null,
      models: opts.models,
      efforts: opts.efforts,
      onProgress: (r) => {
        if (!opts.json) {
          process.stderr.write(
            `  [live] ${r.model} · ${r.category} · ${r.effort} -> score=${r.score} (${r.latencyMs}ms)\n`
          );
        }
      },
    });
  }

  const analysis = analyzeRuns(runs, {
    tolerance: opts.tolerance,
    source: opts.mode,
  });

  const written = [];
  if (opts.svg) {
    const p = await writeTextFile(opts.svg, renderSvg(analysis));
    written.push(`SVG chart: ${p}`);
  }
  if (opts.html) {
    const p = await writeTextFile(opts.html, renderHtml(analysis));
    written.push(`HTML report: ${p}`);
  }
  if (opts.emitRouter) {
    const out = await emitRouter(analysis, resolve(opts.emitRouter));
    written.push(`Router JSON: ${out.routerJsonPath}`);
    written.push(`Routing guide: ${out.agentsMdPath}`);
  }

  if (opts.json) {
    process.stdout.write(JSON.stringify(analysis, null, 2) + '\n');
  } else {
    process.stdout.write(renderTerminal(analysis, { color: opts.color }));
    if (written.length > 0) {
      process.stdout.write('  Artifacts written:\n');
      for (const line of written) {
        process.stdout.write(`    - ${line}\n`);
      }
      process.stdout.write('\n');
    }
  }
}

main().catch((err) => {
  process.stderr.write(`Error: ${err.message}\n`);
  process.exit(1);
});
