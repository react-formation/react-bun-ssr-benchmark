# rbssr vs Next.js benchmark summary

- Generated at: 2026-03-30T13:21:39.134Z
- Machine: Apple M1 Pro
- Platform: darwin (arm64)
- Versions: rbssr 0.3.2, Next.js 15.5.14, @next/mdx 15.5.14, Bun 1.3.10, Node v22.18.0, autocannon 8.0.0
- Config: 5 clean builds per app, 5 warm benchmark runs per route, 200 warm-up requests per route, concurrency 50, duration 20s

## Build

| App | Median clean build (s) |
| --- | ---: |
| rbssr | 0.13 |
| Next.js (Node) | 7.53 |
| Next.js (Bun) | 9.08 |

## Warm serve

### /content

| App | req/s | avg latency (ms) | p95 latency (ms) |
| --- | ---: | ---: | ---: |
| rbssr | 4974.36 | 9.55 | 15.00 |
| Next.js (Node) | 320.93 | 154.75 | 210.00 |
| Next.js (Bun) | 431.37 | 115.12 | 159.00 |


### /data

| App | req/s | avg latency (ms) | p95 latency (ms) |
| --- | ---: | ---: | ---: |
| rbssr | 780.91 | 63.40 | 106.00 |
| Next.js (Node) | 108.64 | 454.41 | 526.00 |
| Next.js (Bun) | 154.42 | 321.94 | 411.00 |

