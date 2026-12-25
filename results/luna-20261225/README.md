# 9,953 attempts on GPT-6 Luna. What did four concurrent requests change?

[По-русски](ru.md) · [Histogram](histogram.csv) · [Offline analysis](analyze.py)

On 25 December 2026 we sent 9,953 measured requests to GPT-6 Luna through API429 on one account. We observed **zero HTTP 429 responses**. Twenty attempts returned no HTTP status to the client. The pre-set failure budget stopped the run 47 attempts short of 10,000. One preliminary call is excluded.

| Batch width | Attempts | Valid OK | HTTP 429 | No status | p50 ms | p95 ms |
|---|---:|---:|---:|---:|---:|---:|
| 1 | 1,991 | 1,989 | 0 | 2 | 5,804 | 9,216 |
| 2 | 3,982 | 3,975 | 0 | 7 | 5,927 | 9,133 |
| 4 | 3,980 | 3,969 | 0 | 11 | 6,112 | 9,431 |
| All | 9,953 | 9,933 | 0 | 20 | 5,971 | 9,216 |

![Client latency among valid responses, by batch width](latency.svg)

With four concurrent starts the median was 308 ms higher than with one (+5.3%). The p95 difference was 215 ms. The two-wide group had the lowest observed p95. These are descriptive differences. Requests in one batch share conditions and the batches ran at different times.

## Why the run stopped

In batch 4,977 one of two attempts ended without an HTTP status after 30,003 ms. Its peer returned OK. We counted both before evaluating the stop rule. All 20 such failures (0.201% of attempts) lasted 30,001–30,017 ms. This is consistent with a timeout. Status 0 is a client marker. The cause and any upstream status are unknown. All 9,933 recorded HTTP responses were valid 200s. The observed 429 share was 0/9,953 across attempts and 0/9,933 among received responses.

## Reproduce the analysis

Run `python3 analyze.py` here with Python 3.9+. It checks the batch counts, prints the table and regenerates the chart using only grouped counts by width, status and elapsed millisecond. Each valid observation contributes its frequency. For each percentile, sort the valid durations and take rank ceil(q × n), starting at 1. The pooled row uses all valid observations. The histogram omits ordering, so it cannot establish the stopping sequence on its own.

The run spanned 11:04:42–20:56:43 UTC. Each request used the same prompt, “Reply OK”, and max_tokens=8. We checked the returned model and integer input and output usage (0–64 each). Every valid reply trimmed to OK. Timings include client networking and response parsing. Cache behavior is unknown.

Each ten-attempt block rotated [1, 2, 4, 2, 1] left by one additional position, beginning unshifted. We started a batch together and awaited its slowest member. After checking stop conditions we paused for max(100 ms, 250 ms × width − elapsed batch time). No retries. Stop conditions included any 4xx, invalid 200, three consecutive entirely failed batches, 20 cumulative failures, time and spend guards.

The observed average was just 0.28 attempts/s, including waits. Four simultaneous starts do not establish sustained four requests/s. This single short-prompt workload cannot establish a rate limit, the behavior of other models or the latency of long generations. When sizing a queue, track completed work, missing responses and observed 429s separately.
