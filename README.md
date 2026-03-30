# react-bun-ssr benchmarks

Standalone benchmark suite for a small, honest comparison between:

- `react-bun-ssr` on Bun
- Next.js on Node
- Next.js on Bun

The suite benchmarks two production routes:

- `/content`: a docs-like markdown content page
- `/data`: an SSR page that reads a local JSON file and renders a 100-item catalog

This project intentionally benchmarks the published `react-bun-ssr` package instead of a local checkout.

## Commands

```bash
bun install
bun run bench:sync
bun run bench:run
bun run bench:run:quick
bun run bench:report
```

`bench:run` writes:

- `results/rbssr-vs-next.latest.json`
- `results/rbssr-vs-next.latest.md`

## Layout

- `fixtures/`: canonical markdown and JSON benchmark fixtures
- `apps/rbssr-app/`: Bun-native `react-bun-ssr` benchmark app
- `apps/next-app/`: Next.js App Router benchmark app
- `scripts/`: fixture sync, benchmark runner, and report helpers
- `results/`: generated benchmark reports
