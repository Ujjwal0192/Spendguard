import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { USERS, startTestServer } from '../tests/helpers.mjs';

const args = process.argv.slice(2);
const argValue = (flag, fallback) => (args.includes(flag) ? Number(args[args.indexOf(flag) + 1]) : fallback);
const rows = argValue('--rows', 50_000);
const runs = argValue('--runs', 3);
const here = path.dirname(fileURLToPath(import.meta.url));

execFileSync('node', [path.join(here, 'seed.mjs'), '--rows', String(rows)], { stdio: 'inherit' });

// Limits are raised so the rate limiter does not distort timings; tests cover the limiter separately.
const t = await startTestServer({
  RATE_LIMIT_WRITE_PER_MIN: '100000',
  RATE_LIMIT_DECISION_PER_MIN: '100000',
  RATE_LIMIT_EXPORT_PER_MIN: '100000',
});
const [alice, manager, finance] = await Promise.all([USERS.alice, USERS.managerEng, USERS.finance].map(t.login));

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const round = (n) => Math.round(n * 100) / 100;

async function averageMs(times, request) {
  let total = 0;
  for (let i = 0; i < times; i += 1) {
    const started = performance.now();
    const res = await request();
    total += performance.now() - started;
    if (res.status !== 200) throw new Error(`unexpected ${res.status}: ${res.text}`);
  }
  return round(total / times);
}

const results = [];
for (let run = 1; run <= runs; run += 1) {
  const r = {};
  r.managerQueueMs = await averageMs(20, () => t.call('GET', '/approvals/queue?limit=50', { token: manager.token }));
  r.financeQueueMs = await averageMs(20, () => t.call('GET', '/approvals/queue?limit=50', { token: finance.token }));
  r.myClaimsMs = await averageMs(20, () => t.call('GET', '/claims?limit=50', { token: alice.token }));
  r.filteredListMs = await averageMs(20, () => t.call('GET', '/claims?status=APPROVED&category=MEALS&limit=50', { token: finance.token }));
  r.summaryMs = await averageMs(5, () => t.call('GET', '/reports/summary', { token: finance.token }));

  const started = performance.now();
  const csv = await t.call('GET', '/reports/export.csv', { token: finance.token });
  r.csvMs = round(performance.now() - started);
  r.csvRows = Number(csv.headers.get('x-row-count'));

  const burstStarted = performance.now();
  const burst = await Promise.all(Array.from({ length: 20 }, () =>
    t.call('POST', '/claims', { token: alice.token, body: t.claimPayload() })));
  r.createBurstMs = round(performance.now() - burstStarted);
  r.createBurstOk = burst.filter((x) => x.status === 201).length;

  const claim = (await t.call('POST', '/claims', { token: alice.token, body: t.claimPayload() })).body.data.claim;
  const raceStarted = performance.now();
  const race = await Promise.all(Array.from({ length: 50 }, () =>
    t.call('PATCH', `/approvals/${claim.id}/decision`, { token: manager.token, body: { decision: 'APPROVE' } })));
  r.raceMs = round(performance.now() - raceStarted);
  r.raceOk = race.filter((x) => x.status === 200).length;
  r.raceConflicts = race.filter((x) => x.status === 409).length;
  r.raceOther = 50 - r.raceOk - r.raceConflicts;
  results.push(r);
}

const [[{ version }]] = await t.pool.query('SELECT VERSION() AS version');
const [[{ total }]] = await t.pool.query('SELECT COUNT(*) AS total FROM expense_claims');
const environment = {
  node: process.version, mysql: version, claimsInTable: Number(total), runs,
  cpu: os.cpus()[0]?.model, cores: os.cpus().length, note: 'API runs in the same process as the load client; MySQL on localhost.',
};

const metricKeys = Object.keys(results[0]);
process.stdout.write(`\n${'metric'.padEnd(18)}${results.map((_, i) => `run${i + 1}`.padStart(10)).join('')}${'median'.padStart(10)}\n`);
for (const key of metricKeys) {
  const values = results.map((r) => r[key]);
  process.stdout.write(`${key.padEnd(18)}${values.map((v) => String(v).padStart(10)).join('')}${String(median(values)).padStart(10)}\n`);
}
process.stdout.write(`\n${JSON.stringify(environment, null, 2)}\n`);
if (results.some((r) => r.raceOther > 0 || r.createBurstOk !== 20)) {
  process.stdout.write('\nWARNING: unexpected responses during the race or burst. Do not quote these numbers.\n');
}

const outFile = path.join(here, '..', 'benchmark-results.json');
fs.writeFileSync(outFile, JSON.stringify({ environment, results }, null, 2));
process.stdout.write(`\nSaved ${outFile}\n`);
await t.close();
