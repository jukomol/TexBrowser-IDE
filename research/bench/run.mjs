#!/usr/bin/env node
// Compile every project of a corpus in the browser engine and on desktop TeX Live.
// Usage: node research/bench/run.mjs --corpus <dir> --out <dir> [--jobs 2] [--shelf 0] [--only id,id]
// <corpus>/<id>/src/ holds one project. Results: <out>/<id>/{browser,native}.{pdf,log} and <out>/runs.json.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { parseArgs } from 'node:util';
import { zipSync } from 'fflate';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const { values: a } = parseArgs({ options: { corpus: { type: 'string' }, out: { type: 'string' }, jobs: { type: 'string', default: '2' }, shelf: { type: 'string', default: '1' }, only: { type: 'string' } } });
const TIMEOUT = 180_000;
const only = a.only?.split(',');
const ids = fs.readdirSync(a.corpus).filter((d) => fs.existsSync(path.join(a.corpus, d, 'src')) && (!only || only.includes(d))).sort();
fs.mkdirSync(a.out, { recursive: true });

function readProject(root) {
  const files = {};
  const walk = (dir, rel) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(dir, e.name), r);
      else if (e.isFile()) files[r] = new Uint8Array(fs.readFileSync(path.join(dir, e.name)));
    }
  };
  walk(root, '');
  // An empty anchor file stops unzipProject from stripping a single top-level folder,
  // which would make browser and desktop paths differ.
  files['.anchor'] = new Uint8Array();
  return files;
}

const server = await createServer({ logLevel: 'error', server: { port: 0, host: '127.0.0.1', watch: null } });
await server.listen();
const base = server.resolvedUrls.local[0];
// CHROMIUM_PATH: use an already installed browser instead of Playwright's own download.
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });

/** Cold compile (new browser profile, empty caches) followed by a warm clean one and an incremental one. */
async function runBrowser(id, outDir) {
  const context = await browser.newContext({ timezoneId: 'UTC' });
  const page = await context.newPage();
  let bytes = 0;
  context.on('response', (r) => { if (/\/(engine|shelf)\//.test(r.url())) bytes += Number(r.headers()['content-length'] ?? 0); });
  try {
    await page.goto(new URL(`engine-harness.html?shelf=${a.shelf}`, base).href);
    await page.waitForFunction(() => window.engine);
    const zip = Buffer.from(zipSync(readProject(path.join(a.corpus, id, 'src')), { level: 1 })).toString('base64');
    const r = await page.evaluate(async (b64) => {
      const { unzipProject } = await import('/src/storage/local-disk.ts');
      const { guessMainFile } = await import('/src/state/workspace.ts');
      // Copy of the private detectEngine() in src/state/actions.ts, which cannot be imported without the UI.
      function detectEngine(main) {
        return /\\usepackage(\[[^\]]*\])?\{(fontspec|unicode-math|polyglossia|xeCJK)\}/.test(main) ? 'xetex' : 'pdftex';
      }
      const imported = unzipProject(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
      const mainFile = guessMainFile(imported);
      if (!mainFile) return { error: 'no main file' };
      const engine = detectEngine(imported.find((f) => f.path === mainFile)?.text ?? '');
      const damaged = imported.filter((f) => f.text?.includes('\ufffd')).map((f) => f.path);
      const { encodeText } = await import('/src/utils/encoding.ts');
      // As Workspace.compileFiles() does.
      const files = imported.map((f) => ({ path: f.path, data: f.encoding ? encodeText(f.text, f.encoding) : (f.text ?? f.data) }));
      const go = async (clean) => {
        const t = performance.now();
        const res = await window.engine.compile({ files, mainFile, engine, bibtex: 'auto', makeindex: true, maxPasses: 5, haltOnError: false, synctex: true, clean, useShelf: true });
        return { res, ms: Math.round(performance.now() - t) };
      };
      const meta = { mainFile, engine, damaged };
      try {
        const cold = await go(true);
        const { pdf, log, bibtexLog, status, passes, fetched, unresolved, collections, notices, steps } = cold.res;
        let bin = '';
        if (pdf) for (let i = 0; i < pdf.length; i += 32768) bin += String.fromCharCode(...pdf.subarray(i, i + 32768));
        const out = { ...meta, status, passes, fetched, unresolved, collections, notices, steps: steps.map((s) => [s.tool, s.exitCode, s.ms]), coldMs: cold.ms, pdf: pdf ? btoa(bin) : null, log, bibtexLog };
        try { out.warmMs = (await go(true)).ms; out.incrementalMs = (await go(false)).ms; } catch (e) { out.rerunError = String(e); }
        return out;
      } catch (e) { return { ...meta, error: String(e) }; }
    }, zip);
    if (r.pdf) fs.writeFileSync(path.join(outDir, 'browser.pdf'), Buffer.from(r.pdf, 'base64'));
    fs.writeFileSync(path.join(outDir, 'browser.log'), `${r.log ?? r.error ?? ''}\n${r.bibtexLog ? `=== blg ===\n${r.bibtexLog}` : ''}`);
    delete r.pdf; delete r.log; delete r.bibtexLog;
    return { ...r, downloadBytes: bytes };
  } catch (e) {
    return { error: String(e).slice(0, 500), downloadBytes: bytes };
  } finally { await context.close(); }
}

function latexmk(src, work, mainFile, engine) {
  fs.rmSync(work, { recursive: true, force: true });
  fs.cpSync(src, work, { recursive: true });
  const cwd = path.join(work, path.dirname(mainFile));
  const main = path.basename(mainFile);
  const job = main.replace(/\.[^.]+$/, '');
  // -norc: a submission must not configure latexmk (an rc file is executable Perl).
  const args = ['-norc', engine === 'xetex' ? '-pdfxe' : '-pdf', '-interaction=nonstopmode', '-file-line-error', '-f', main];
  // Sources often ship a stale PDF of the paper; it must not count as output.
  fs.rmSync(path.join(cwd, `${job}.pdf`), { force: true });
  return new Promise((resolve) => {
    const t = Date.now();
    const p = spawn('latexmk', args, { cwd, stdio: 'ignore', detached: true, env: { PATH: process.env.PATH, HOME: work, TZ: 'UTC', LANG: 'C.UTF-8' } });
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; process.kill(-p.pid, 'SIGKILL'); }, TIMEOUT);
    p.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ exitCode: code, timedOut, ms: Date.now() - t, pdf: path.join(cwd, `${job}.pdf`), log: path.join(cwd, `${job}.log`), blg: path.join(cwd, `${job}.blg`) });
    });
  });
}

async function runNative(id, outDir, mainFile, engine) {
  const src = path.join(a.corpus, id, 'src');
  const work = path.resolve(outDir, 'work');
  const one = await latexmk(src, work, mainFile, engine);
  const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'latin1') : '');
  if (fs.existsSync(one.pdf)) fs.copyFileSync(one.pdf, path.join(outDir, 'native.pdf'));
  const blg = read(one.blg);
  fs.writeFileSync(path.join(outDir, 'native.log'), `${read(one.log)}\n${blg ? `=== blg ===\n${blg}` : ''}`, 'latin1');
  // A second full build is the comparator's negative control.
  const two = await latexmk(src, work, mainFile, engine);
  if (fs.existsSync(two.pdf)) fs.copyFileSync(two.pdf, path.join(outDir, 'native2.pdf'));
  fs.rmSync(work, { recursive: true, force: true });
  return { exitCode: one.exitCode, timedOut: one.timedOut, ms: one.ms };
}

const runs = {};
const queue = [...ids];
await Promise.all(Array.from({ length: Number(a.jobs) }, async () => {
  for (let id; (id = queue.shift()); ) {
    const outDir = path.join(a.out, id);
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(outDir, { recursive: true });
    const b = await runBrowser(id, outDir);
    const n = b.mainFile ? await runNative(id, outDir, b.mainFile, b.engine) : null;
    runs[id] = { browser: b, native: n };
    fs.writeFileSync(path.join(a.out, 'runs.json'), JSON.stringify(runs, null, 1));
    console.log(id, b.engine, b.mainFile, '| browser', b.status ?? b.error, b.coldMs, b.warmMs, '| desktop', n?.exitCode, n?.ms);
  }
}));
await browser.close();
await server.close();
