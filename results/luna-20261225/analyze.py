"""Python 3.9+, offline. Run from any directory. No live traffic."""
import csv
from math import ceil
from pathlib import Path

root = Path(__file__).resolve().parent
with (root / "histogram.csv").open() as f:
    rows = [tuple(map(int, row)) for row in list(csv.reader(f))[1:]]
assert all(w in (1, 2, 4) and ms > 0 and n > 0 for w, status, ms, n in rows)
assert len({r[:3] for r in rows}) == len(rows)
assert sum(n for *_, n in rows) == 9953

# Reconstruct the scheduled widths up to the stop, without sending requests.
counts = {1: 0, 2: 0, 4: 0}
order = [1, 2, 4, 2, 1]
for group in range(4977):
    counts[order[(group // 5 + group) % 5]] += 1

print("width attempts valid HTTP429 no_response p50_ms p95_ms")
stats = []
for width in (1, 2, 4, None):
    sample = [r for r in rows if width is None or r[0] == width]
    total = sum(n for *_, n in sample)
    if width:
        assert total == width * counts[width]
    valid = sorted(ms for _, s, ms, n in sample if s == 200 for _ in range(n))
    limited = sum(n for _, s, _, n in sample if s == 429)
    missing = sum(n for _, s, _, n in sample if s == 0)
    assert len(valid) + limited + missing == total
    p50, p95 = (valid[ceil(q * len(valid)) - 1] for q in (.50, .95))
    print(width or "all", total, len(valid), limited, missing, p50, p95)
    stats.append((width, len(valid), p50, p95))

svg = ['<svg xmlns="http://www.w3.org/2000/svg" width="860" height="390" viewBox="0 0 860 390">',
       '<rect width="860" height="390" fill="#111923"/>',
       '<g font-family="sans-serif" fill="white" font-size="18">',
       '<text x="24" y="40" font-size="24">GPT-6 Luna · API429 · 2026-12-25</text>',
       '<text x="24" y="78">Batch width · valid n</text>',
       '<text x="240" y="78" fill="#70e3cc">p50 (ms)</text>',
       '<text x="365" y="78" fill="#ffbb73">p95 (ms)</text>']
for i, (w, n, p50, p95) in enumerate(stats):
    y = 105 + 70*i
    svg.append(f'<text x="24" y="{y+23}">{w or "All"} · {n}</text>')
    for offset, ms, color in [(0, p50, "#70e3cc"), (25, p95, "#ffbb73")]:
        length = ms / 20
        svg.append(f'<rect x="240" y="{y+offset}" width="{length}" height="16" fill="{color}"/>')
        svg.append(f'<text x="{250+length}" y="{y+offset+15}">{ms}</text>')
(root / "latency.svg").write_text("\n".join(svg + ["</g></svg>\n"]), encoding="utf-8")
