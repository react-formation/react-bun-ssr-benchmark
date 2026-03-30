# rbssr vs Next.js benchmark summary

- Generated at: 2026-03-30T18:22:52.094Z
- Machine: Apple M1 Pro
- Platform: darwin (arm64)
- Versions: rbssr 0.4.0, Next.js 15 15.5.14, @next/mdx 15 15.5.14, Next.js 16 16.2.1, @next/mdx 16 16.2.1, Bun 1.3.10, Node 22 v22.18.0, Node 24 v24.14.1, autocannon 8.0.0
- Config: 4 clean builds per app, 5 warm benchmark runs per route, 200 warm-up requests per route, concurrency 100, duration 30s

## Build

| App | Median clean build (s) |
| --- | ---: |
| rbssr | 0.16 |
| Next.js 15 (Node 22) | 10.08 |
| Next.js 15 (Node 24) | 9.23 |
| Next.js 15 (Bun) | 11.54 |
| Next.js 16 (Node 22) | 3.20 |
| Next.js 16 (Node 24) | 3.13 |
| Next.js 16 (Bun) | 3.16 |


## Warm serve

### /content

| App | req/s | avg latency (ms) | p95 latency (ms) |
| --- | ---: | ---: | ---: |
| rbssr | 3686.68 | 26.61 | 50.00 |
| Next.js 15 (Node 22) | 261.99 | 379.12 | 417.00 |
| Next.js 15 (Node 24) | 349.87 | 283.93 | 316.00 |
| Next.js 15 (Bun) | 349.19 | 284.29 | 332.00 |
| Next.js 16 (Node 22) | 362.02 | 274.35 | 320.00 |
| Next.js 16 (Node 24) | 517.27 | 192.20 | 231.00 |
| Next.js 16 (Bun) | 434.41 | 228.91 | 280.00 |


### /data

| App | req/s | avg latency (ms) | p95 latency (ms) |
| --- | ---: | ---: | ---: |
| rbssr | 640.91 | 155.06 | 230.00 |
| Next.js 15 (Node 22) | 84.83 | 1155.08 | 1195.00 |
| Next.js 15 (Node 24) | 104.29 | 944.21 | 985.00 |
| Next.js 15 (Bun) | 122.88 | 803.96 | 903.00 |
| Next.js 16 (Node 22) | 137.33 | 718.91 | 770.00 |
| Next.js 16 (Node 24) | 170.23 | 580.81 | 626.00 |
| Next.js 16 (Bun) | 179.34 | 548.97 | 610.00 |

