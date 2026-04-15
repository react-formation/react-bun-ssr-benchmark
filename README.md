# react-bun-ssr benchmarks

Standalone benchmark suite for a small, honest comparison between:

- `react-bun-ssr` on Bun
- Next.js 15 on Node 22
- Next.js 15 on Node 24
- Next.js 15 on Bun
- Next.js 16 on Node 22
- Next.js 16 on Node 24
- Next.js 16 on Bun

The suite benchmarks two production routes:

- `/content`: a docs-like markdown content page
- `/data`: an SSR page that reads a local JSON file and renders a 100-item catalog

This project intentionally benchmarks the published `react-bun-ssr` package instead of a local checkout.

## Commands

```bash
bun install
bun run bench:sync
bun run bench:run
bun run bench:run:bun
bun run bench:run:quick
bun run bench:report
```

Node-based rows auto-discover Node 22 and Node 24 from `~/.nvm/versions/node`. You can override either binary with `BENCH_NODE22_BIN` or `BENCH_NODE24_BIN`.

Use `BENCH_APP_KEYS=bun bun run bench:run` or `bun run bench:run:bun` to rerun only Bun-backed rows and preserve the previous Node-backed rows from the latest JSON report.

`bench:run` writes:

- `results/rbssr-vs-next.latest.json`
- `results/rbssr-vs-next.latest.md`
- `results/rbssr-vs-next.history.json`
- `results/rbssr-vs-next.history.md`

## Layout

- `fixtures/`: canonical markdown and JSON benchmark fixtures
- `apps/rbssr-app/`: Bun-native `react-bun-ssr` benchmark app
- `apps/next-app/`: Next.js 16 App Router benchmark app
- `apps/next15-app/`: Next.js 15 App Router benchmark app
- `scripts/`: fixture sync, benchmark runner, and report helpers
- `results/`: generated benchmark reports
