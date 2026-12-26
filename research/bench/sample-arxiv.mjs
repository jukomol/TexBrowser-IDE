#!/usr/bin/env node
// Draw a seeded random sample of arXiv submissions and unpack their TeX sources.
// Usage: node research/bench/sample-arxiv.mjs --out <dir> --attempts 60 [--seed 20261226] [--skip 0]
// Writes <out>/<id>/src/... and <out>/sample.json (one row per attempt, exclusions included).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';

const { values: a } = parseArgs({ options: { out: { type: 'string' }, attempts: { type: 'string', default: '60' }, seed: { type: 'string', default: '20261226' }, skip: { type: 'string', default: '0' } } });
if (!a.out) throw new Error('--out is required');

/** mulberry32: small deterministic PRNG, so the sample can be redrawn from the seed. */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(Number(a.seed));
// Numbers above a month's last submission give 404 and are logged as "no-such-paper";
// rejecting them keeps the draw uniform within the month.
const draw = () => {
  const y = 15 + Math.floor(rand() * 11);
  const m = 1 + Math.floor(rand() * 12);
  return `${y}${String(m).padStart(2, '0')}.${String(1 + Math.floor(rand() * 25000)).padStart(5, '0')}`;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const curl = (url, file) => execFileSync('curl', ['-sL', '--max-time', '60', '-A', 'tex-fidelity-study', '-o', file, '-w', '%{http_code}', url], { encoding: 'utf8' });

fs.mkdirSync(a.out, { recursive: true });
const rows = [];
for (let i = 0; i < Number(a.skip); i++) draw();
for (let i = 0; i < Number(a.attempts); i++) {
  const id = draw();
  const dir = path.join(a.out, id);
  const tmp = path.join(a.out, `${id}.download`);
  const row = { id, draw: Number(a.skip) + i };
  rows.push(row);
  const t = Date.now();
  try {
    const code = curl(`https://export.arxiv.org/e-print/${id}`, tmp);
    if (code !== '200') { row.excluded = code === '404' || code === '400' ? 'no-such-paper' : `http-${code}`; continue; }
    const raw = fs.readFileSync(tmp);
    row.sha256 = crypto.createHash('sha256').update(raw).digest('hex');
    if (raw.subarray(0, 4).toString() === '%PDF') { row.excluded = 'pdf-only'; continue; }
    const data = raw[0] === 0x1f && raw[1] === 0x8b ? zlib.gunzipSync(raw) : raw;
    const src = path.join(dir, 'src');
    fs.mkdirSync(src, { recursive: true });
    if (data.subarray(257, 262).toString() === 'ustar') {
      const tar = path.join(dir, 'src.tar');
      fs.writeFileSync(tar, data);
      execFileSync('tar', ['-xf', tar, '-C', src, '--no-same-owner', '--no-same-permissions']);
      fs.rmSync(tar);
    } else fs.writeFileSync(path.join(src, 'main.tex'), data); // single-file submission
    const names = execFileSync('find', [src, '-type', 'f'], { encoding: 'utf8' });
    if (!/\.(tex|ltx)$/im.test(names)) { row.excluded = 'no-tex-source'; continue; }
  } catch (e) {
    row.excluded = `download-error: ${String(e.message).split('\n')[0]}`;
  } finally {
    fs.rmSync(tmp, { force: true });
    fs.writeFileSync(path.join(a.out, 'sample.json'), JSON.stringify(rows, null, 1));
    console.log(id, row.excluded ?? 'ok');
    await sleep(Math.max(0, 3000 - (Date.now() - t))); // arXiv: at most one request per 3 s
  }
}
