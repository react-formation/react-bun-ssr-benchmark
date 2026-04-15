# rbssr vs Next.js benchmark summary

- Generated at: 2026-04-15T19:00:12.255Z
- Machine: Apple M1 Pro
- Platform: darwin (arm64)
- Versions: rbssr 0.4.0, Next.js 15 15.5.14, @next/mdx 15 15.5.14, Next.js 16 16.2.1, @next/mdx 16 16.2.1, Bun 1.3.12, Node 22 v22.18.0, Node 24 v24.14.1, autocannon 8.0.0
- Config: 4 clean builds per app, 5 warm benchmark runs per route, 200 warm-up requests per route, concurrency 100, duration 30s
- Rows benchmarked in this run: rbssr, Next.js 15 (Bun), Next.js 16 (Bun)

## Build

| App | Median clean build (s) |
| --- | ---: |
| rbssr | 0.13 |
| Next.js 15 (Node 22) | 10.08 |
| Next.js 15 (Node 24) | 9.23 |
| Next.js 15 (Bun) | 8.62 |
| Next.js 16 (Node 22) | 3.20 |
| Next.js 16 (Node 24) | 3.13 |
| Next.js 16 (Bun) | 2.12 |


## Warm serve

### /content

| App | req/s | avg latency (ms) | p95 latency (ms) |
| --- | ---: | ---: | ---: |
| rbssr | 4939.52 | 19.73 | 24.00 |
| Next.js 15 (Node 22) | 261.99 | 379.12 | 417.00 |
| Next.js 15 (Node 24) | 349.87 | 283.93 | 316.00 |
| Next.js 15 (Bun) | 492.84 | 202.11 | 226.00 |
| Next.js 16 (Node 22) | 362.02 | 274.35 | 320.00 |
| Next.js 16 (Node 24) | 517.27 | 192.20 | 231.00 |
| Next.js 16 (Bun) | 587.95 | 168.99 | 194.00 |


### /data

| App | req/s | avg latency (ms) | p95 latency (ms) |
| --- | ---: | ---: | ---: |
| rbssr | 874.11 | 113.63 | 158.00 |
| Next.js 15 (Node 22) | 84.83 | 1155.08 | 1195.00 |
| Next.js 15 (Node 24) | 104.29 | 944.21 | 985.00 |
| Next.js 15 (Bun) | 159.84 | 618.69 | 683.00 |
| Next.js 16 (Node 22) | 137.33 | 718.91 | 770.00 |
| Next.js 16 (Node 24) | 170.23 | 580.81 | 626.00 |
| Next.js 16 (Bun) | 236.25 | 421.62 | 483.00 |

