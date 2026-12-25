import { createServer } from 'node:http';
import { once } from 'node:events';
import { writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { retryAfterMs } from './index.js';

const cap = 8;
const jobs = 2500;
// All requests in a synchronized batch share the same logical second.
// The next batch starts only after every HTTP response is received.
// Prioritize queued retries deterministically regardless of TCP arrival order.
const server = createServer((req, res) => {
  if (Number(req.headers['x-batch-position']) >= cap) res.writeHead(429, { 'Retry-After': '1' });
  else res.writeHead(200);
  res.end();
});

async function run(width, url) {
  const pending = Array.from({length: jobs}, (_, i) => ({id:i, attempts:0}));
  const rows = [];
  let ticks = 0, attempts = 0, errors = 0, failed = 0;
  while (pending.length) {
    const batch = pending.splice(0, width);
    const replies = await Promise.all(batch.map(async (job,position) => {
      job.attempts++;
      const r = await fetch(url, { headers:{'x-batch-position': String(position)}, redirect:'error', signal:AbortSignal.timeout(5000) });
      await r.arrayBuffer();
      if (r.status === 429) assert.equal(retryAfterMs(r.headers.get('retry-after')), 1000);
      else assert.equal(r.status, 200);
      return r.status;
    }));
    const retry = [];
    replies.forEach((status,i) => {
      if (status !== 429) return;
      errors++;
      if (batch[i].attempts < 3) retry.push(batch[i]);
      else failed++;
    });
    pending.unshift(...retry);
    ticks++;
    attempts += batch.length;
    rows.push([width,ticks,batch.length,replies.filter(s=>s===429).length,failed].join(','));
  }
  return {summary:{width,jobs,attempts,errors,failed,ticks},rows};
}
const out = [];
try {
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const url = 'http://127.0.0.1:'+server.address().port+'/';
  for (const width of [2,4,8,16]) out.push(await run(width,url));
} finally {
  server.close();
  server.closeAllConnections();
}
const results = out.map(r=>r.summary);
assert.equal(results.reduce((n,r)=>n+r.jobs,0),10000);
assert.ok(results.every(r=>r.attempts-r.errors+r.failed===jobs));
const write = (file,s) => writeFile(new URL('results/'+file,import.meta.url),s);
await write('summary.json',JSON.stringify({capPerTick:cap,maxAttempts:3,results},null,2)+'\n');
await write('batches.csv',['width,tick,attempts,http429,cumulative_failures',...out.flatMap(r=>r.rows)].join('\n')+'\n');
const svg = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 400" role="img" aria-labelledby="title"><title id="title">API429 local HTTP test, 2500 jobs per group</title><rect width="800" height="400" fill="#102034"/><g font-family="system-ui,sans-serif" fill="#f6fafc"><text x="32" y="48" font-size="27" font-weight="bold">API429 · 10,000 jobs on localhost</text><text x="32" y="86" font-size="17">Requests per batch</text><text x="216" y="86" fill="#76e4d3" font-size="17">Success</text><text x="336" y="86" fill="#ffb467" font-size="17">HTTP 429</text><text x="632" y="86" font-size="17">Total attempts</text>'];
const scale = 384 / Math.max(...results.map(r=>r.attempts));
for (const [i,r] of results.entries()) {
  const y=112+i*56, w=(r.attempts-r.errors)*scale;
  svg.push(`<text x="32" y="${y+22}" font-size="21">${r.width}</text><rect x="216" y="${y}" width="${w}" height="30" fill="#76e4d3"/><rect x="${216+w}" y="${y}" width="${r.errors*scale}" height="30" fill="#ffb467"/><text x="632" y="${y+22}" font-size="18">${r.attempts} (${r.errors} × 429)</text>`);
}
svg.push('<text x="32" y="368" font-size="17">2,500 jobs per run · 8 accepted per tick · up to three attempts</text></g></svg>');
await write('chart.svg',svg.join('\n'));
console.table(results);
