// End-to-end test of the IDE UI in headless Chromium (real engine, real UI).
// Usage: node tests/e2e/ui.mjs [baseUrl]
import { chromium } from 'playwright';
import fs from 'node:fs';

const base = process.argv[2] || 'http://127.0.0.1:5173/';
const OUT = 'tests/e2e/out';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true });
// Behave like current Chrome, whose scroll methods return Promises (an effect that
// returned scrollIntoView()'s result crashed the command palette there).
await context.addInitScript(() => {
  for (const name of ['scrollIntoView', 'scrollTo', 'scrollBy']) {
    const orig = Element.prototype[name];
    Element.prototype[name] = function (...args) {
      orig.apply(this, args);
      return Promise.resolve();
    };
  }
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });

let failed = 0;
const step = async (name, fn) => {
  const t = Date.now();
  try {
    await fn();
    console.log(`✔ ${name} (${Date.now() - t} ms)`);
  } catch (e) {
    failed++;
    console.log(`✖ ${name}: ${e.message}`);
    const state = await page.evaluate(() => {
      const s = window.__TEXBROWSER__?.store.getState();
      return s && { project: s.project?.name, compile: s.compile.status, error: s.compile.error, engine: s.engine.state };
    }).catch(() => null);
    console.log(`   state: ${JSON.stringify(state)}`);
    await page.screenshot({ path: `${OUT}/fail-${name.replace(/\W+/g, '_')}.png` });
  }
};
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
const S = () => page.evaluate(() => { const s = window.__TEXBROWSER__.store.getState(); return { status: s.compile.status, pdf: s.compile.pdf?.length ?? 0, pdfVersion: s.compile.pdfVersion, diags: s.compile.diagnostics, fetched: s.compile.result?.fetched ?? [], ms: s.compile.result?.durationMs, passes: s.compile.result?.passes, active: s.activePath, project: s.project?.name, projectId: s.project?.id, dialog: s.dialog?.type, pdfTarget: !!s.pdfTarget, reveal: s.reveal }; });
const text = (path) => page.evaluate((p) => window.__TEXBROWSER__.actions.workspace().getText(p), path);
const waitCompiled = async (prevVersion, timeout = 240000) => {
  await page.waitForFunction((v) => { const s = window.__TEXBROWSER__.store.getState().compile; return s.status !== 'running' && s.status !== 'idle' && (v === undefined || s.lastCompiledAt > v); }, prevVersion, { timeout });
  return S();
};
const lastCompiledAt = () => page.evaluate(() => window.__TEXBROWSER__.store.getState().compile.lastCompiledAt ?? 0);
const cursorTo = (line, column = 1) => page.evaluate(([l, c]) => { const e = window.__TEXBROWSER__.editor.get(); e.setPosition({ lineNumber: l, column: c }); e.focus(); }, [line, column]);
const lineOf = (needle) => page.evaluate((n) => window.__TEXBROWSER__.editor.get().getModel().getLinesContent().findIndex((l) => l.includes(n)) + 1, needle);
const compileNow = async () => { const t = await lastCompiledAt(); await page.evaluate(() => window.__TEXBROWSER__.actions.compile({ reason: 'manual' })); return waitCompiled(t); };

await step('boot and first compile of the Welcome project', async () => {
  await page.goto(base);
  await page.waitForFunction(() => window.__TEXBROWSER__ && !window.__TEXBROWSER__.store.getState().booting, null, { timeout: 60000 });
  const s = await waitCompiled();
  assert(s.pdf > 10000, `no PDF (status ${s.status})`);
  await page.waitForFunction(() => document.querySelectorAll('[data-page] canvas').length > 0, null, { timeout: 30000 });
  await page.screenshot({ path: `${OUT}/01-welcome.png` });
});

await step('incremental recompile is fast', async () => {
  const s = await compileNow();
  assert(s.ms < 3000, `recompile took ${s.ms} ms`);
  console.log(`   recompile: ${s.ms} ms, ${s.passes} pass(es)`);
});

await step('slash menu → table wizard inserts a booktabs table', async () => {
  await page.evaluate(() => window.__TEXBROWSER__.store.setState({ settings: { ...window.__TEXBROWSER__.store.getState().settings, autoCompile: false } }));
  const line = await lineOf('\\section{Where next?}');
  await cursorTo(line - 1, 1);
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.type('/tab');
  await page.getByRole('listbox', { name: 'Insert block' }).waitFor({ timeout: 5000 });
  await page.screenshot({ path: `${OUT}/02-slash-menu.png` });
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'Insert table' }).waitFor();
  await page.screenshot({ path: `${OUT}/03-table-wizard.png` });
  await page.getByRole('button', { name: /Insert 3 × 3 table/ }).click();
  await page.waitForTimeout(200);
  const src = await text('main.tex');
  assert(src.includes('\\begin{tabular}{ccc}') && src.includes('Header 1'), 'table not inserted');
  assert(!src.split('\n').some((l) => l.trim() === '/tab'), 'slash query text left behind');
});

await step('slash menu → matrix wizard with live preview', async () => {
  await page.keyboard.press('Escape');
  const line = await lineOf('\\section{Where next?}');
  await cursorTo(line - 1, 1);
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.type('/matr');
  await page.getByRole('listbox', { name: 'Insert block' }).waitFor();
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'Insert matrix' }).waitFor();
  await page.locator('.katex').first().waitFor();
  await page.screenshot({ path: `${OUT}/04-matrix-wizard.png` });
  await page.getByRole('button', { name: 'Insert matrix' }).click();
  await page.waitForTimeout(200);
  assert((await text('main.tex')).includes('\\begin{pmatrix}'), 'matrix not inserted');
});

await step('the document with inserted blocks compiles', async () => {
  const s = await compileNow();
  assert(s.status === 'success' || s.status === 'warnings', `status ${s.status}: ${s.diags.filter((d) => d.severity === 'error').map((d) => d.message).join('; ')}`);
});

await step('undefined \\SI → friendly explanation → one-click fix', async () => {
  const line = await lineOf('\\section{Where next?}');
  await cursorTo(line - 1, 1);
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.type('Speed of light: \\SI{3e8}{\\metre\\per\\second}.');
  const s = await compileNow();
  assert(s.status === 'errors', `expected errors, got ${s.status}`);
  const fix = page.getByRole('button', { name: /Add \\usepackage\{siunitx\}/ }).first();
  await fix.waitFor({ timeout: 5000 });
  await page.screenshot({ path: `${OUT}/05-error-overlay.png` });
  await fix.click();
  assert((await text('main.tex')).includes('\\usepackage{siunitx}'), 'package not added');
  const s2 = await compileNow();
  assert(s2.status === 'success' || s2.status === 'warnings', `after fix: ${s2.status}`);
});

await step('SyncTeX forward and inverse search', async () => {
  const line = await lineOf('\\section{Mathematics}');
  await cursorTo(line + 1, 3);
  await page.evaluate(() => window.__TEXBROWSER__.actions.forwardSearch());
  await page.waitForFunction(() => !!window.__TEXBROWSER__.store.getState().pdfTarget);
  await page.locator('.synctex-flash').first().waitFor({ timeout: 5000 });
  await page.screenshot({ path: `${OUT}/06-synctex.png` });
  // Inverse: double-click the highlighted spot — once the smooth scroll has settled.
  const flash = page.locator('.synctex-flash').first();
  let box = await flash.boundingBox();
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(150);
    const next = await flash.boundingBox();
    if (next && box && Math.abs(next.y - box.y) < 0.5) break;
    box = next;
  }
  await page.evaluate(() => window.__TEXBROWSER__.store.setState({ reveal: null }));
  await page.mouse.dblclick(box.x + 20, box.y + box.height / 2);
  await page.waitForFunction(() => window.__TEXBROWSER__.store.getState().reveal, null, { timeout: 5000 });
  const r = (await S()).reveal;
  assert(r.path === 'main.tex' && Math.abs(r.line - (line + 1)) <= 3, `inverse search went to ${r.path}:${r.line}, expected ≈${line + 1}`);
});

await step('create a file through the prompt dialog', async () => {
  await page.evaluate(() => window.__TEXBROWSER__.actions.promptNewFile('chapters'));
  await page.getByRole('dialog').locator('input').fill('results.tex');
  await page.keyboard.press('Enter');
  await page.getByRole('tree').getByText('results.tex').waitFor();
  assert((await S()).active === 'chapters/results.tex', 'new file not opened');
});

await step('command palette opens and runs commands', async () => {
  await page.keyboard.press('Control+Shift+P');
  await page.getByPlaceholder('Type a command, file or /block…').waitFor();
  await page.keyboard.type('outline');
  await page.keyboard.press('Enter');
  await page.getByText('≈', { exact: false }).first().waitFor();
});

await step('command palette stays usable while open (button and Ctrl+P)', async () => {
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /Commands/ }).click();
  await page.getByPlaceholder('Type a command, file or /block…').waitFor();
  // Move through the list (changes the highlighted item, re-running its scroll effect).
  const box = await page.getByRole('dialog').boundingBox();
  for (let y = box.y + 120; y < box.y + 320; y += 20) await page.mouse.move(box.x + 150, y);
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(3000);
  assert((await S()).dialog === 'command-palette', 'the palette closed itself (a dialog error?)');
  const alive = await page.evaluate(() => document.getElementById('root').childElementCount > 0 && !!document.querySelector('.monaco-editor'));
  assert(alive, 'app unmounted while the palette was open');
  const blur = await page.evaluate(() => getComputedStyle(document.querySelector('[role=dialog]').parentElement).backdropFilter);
  assert(!blur || blur === 'none', `dialog backdrop uses backdrop-filter (${blur})`);
  await page.keyboard.press('Escape');
  await page.locator('.monaco-editor textarea').first().focus();
  await page.keyboard.press('Control+P');
  await page.getByPlaceholder('Type a command, file or /block…').waitFor();
  await page.keyboard.press('Escape');
});

await step('files dropped on the editor are ignored; the sidebar is the drop zone', async () => {
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.__TEXBROWSER__.store.setState({ sidebar: 'outline' }));
  const paths = () => page.evaluate(() => window.__TEXBROWSER__.actions.workspace().paths());
  const editorText = () => page.evaluate(() => window.__TEXBROWSER__.editor.get().getValue());
  // Drag OS files over `selector`; optionally drop. Returns how the dragover was answered.
  const drag = (selector, name, drop) =>
    page.evaluate(({ selector, name, drop }) => {
      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], name, { type: 'image/png' }));
      const el = document.querySelector(selector);
      const opts = { bubbles: true, cancelable: true, dataTransfer: dt };
      el.dispatchEvent(new DragEvent('dragenter', opts));
      const over = new DragEvent('dragover', opts);
      el.dispatchEvent(over);
      if (drop) el.dispatchEvent(new DragEvent('drop', opts));
      return { prevented: over.defaultPrevented, effect: dt.dropEffect };
    }, { selector, name, drop });

  const before = await editorText();
  const over = await drag('.monaco-editor .view-lines', 'on-editor.png', false);
  assert(over.prevented && over.effect === 'none', `editor accepted the drag (${JSON.stringify(over)})`);
  // The Files panel opens and shows itself as the drop target; the editor shows nothing.
  await page.getByText('Drop files here — onto a folder to put them inside it').waitFor({ timeout: 2000 });
  assert((await page.evaluate(() => window.__TEXBROWSER__.store.getState().sidebar)) === 'files', 'Files panel not opened');
  assert((await page.getByText('Drop files to add them to the project').count()) === 0, 'editor still shows a drop overlay');
  await page.screenshot({ path: `${OUT}/09-file-drag.png` });
  await drag('.monaco-editor .view-lines', 'on-editor.png', true);
  await page.waitForTimeout(500);
  assert(!(await paths()).includes('on-editor.png'), 'a file dropped on the editor was added');
  assert((await editorText()) === before, 'dropping on the editor changed the source');
  // The highlight clears by itself once the drag is over.
  assert((await page.getByText('Drop files here — onto a folder').count()) === 0, 'drop highlight stuck after the drag ended');

  await drag('[role=tree]', 'dropped-root.png', true);
  await page.waitForFunction(() => window.__TEXBROWSER__.actions.workspace().paths().includes('dropped-root.png'), null, { timeout: 5000 });
  const folder = await page.evaluate(() => {
    const btn = [...document.querySelectorAll('[role=tree] button')].find((b) => b.textContent.trim() === 'images');
    btn.setAttribute('data-test-folder', '');
    return !!btn;
  });
  assert(folder, 'images folder not found in the tree');
  await drag('[data-test-folder]', 'dropped-in-images.png', true);
  await page.waitForFunction(() => window.__TEXBROWSER__.actions.workspace().paths().includes('images/dropped-in-images.png'), null, { timeout: 5000 });
});

await step('a file drag held still over a folder does not flash or move the list', async () => {
  await page.evaluate(() => window.__TEXBROWSER__.store.setState({ sidebar: 'files' }));
  await page.getByRole('tree').getByText('images', { exact: true }).waitFor();
  // Browsers fire dragover only every ~350 ms while the mouse is held still (the HTML spec's
  // pace). Hold a drag over the `images` folder for 3 s at 400 ms and watch the drop zone.
  const r = await page.evaluate(async () => {
    const folder = [...document.querySelectorAll('[role=tree] button')].find((b) => b.textContent.trim() === 'images');
    const dt = new DataTransfer();
    dt.items.add(new File(['x'], 'held.png', { type: 'image/png' }));
    const opts = { bubbles: true, cancelable: true, dataTransfer: dt };
    const banner = () => [...document.querySelectorAll('div')].some((d) => d.textContent === 'Drop files here — onto a folder to put them inside it');
    const highlighted = () => !!folder.parentElement?.className.includes('outline-accent');
    const topBefore = folder.getBoundingClientRect().top;
    folder.dispatchEvent(new DragEvent('dragenter', opts));
    const ticks = [];
    for (let t = 0; t < 3000; t += 400) {
      folder.dispatchEvent(new DragEvent('dragover', opts));
      await new Promise((res) => setTimeout(res, 400));
      ticks.push({ banner: banner(), highlighted: highlighted(), top: folder.getBoundingClientRect().top });
    }
    folder.dispatchEvent(new DragEvent('dragleave', { ...opts, relatedTarget: null }));
    await new Promise((res) => setTimeout(res, 50));
    return { topBefore, ticks, bannerAfter: banner() };
  });
  assert(r.ticks.every((x) => x.banner), `drop zone switched off mid-drag: ${JSON.stringify(r.ticks.map((x) => x.banner))}`);
  assert(r.ticks.every((x) => x.highlighted), `folder highlight blinked: ${JSON.stringify(r.ticks.map((x) => x.highlighted))}`);
  assert(r.ticks.every((x) => Math.abs(x.top - r.topBefore) < 0.5), `the list moved when the drag started (${r.topBefore} → ${r.ticks.map((x) => x.top)})`);
  assert(!r.bannerAfter, 'drop zone still shown after the drag left the window');
});

await step('theme switch to light and back', async () => {
  await page.evaluate(() => window.__TEXBROWSER__.actions.setTheme('light'));
  assert((await page.evaluate(() => document.documentElement.dataset.theme)) === 'light', 'not light');
  await page.screenshot({ path: `${OUT}/07-light-theme.png` });
  await page.evaluate(() => window.__TEXBROWSER__.actions.setTheme('dark'));
});

await step('save a version to history', async () => {
  await page.evaluate(() => window.__TEXBROWSER__.actions.saveVersion('E2E version'));
  await page.evaluate(() => window.__TEXBROWSER__.store.setState({ sidebar: 'history' }));
  await page.getByLabel('Sidebar', { exact: true }).getByText('E2E version').waitFor();
});

await step('download the project as .zip', async () => {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => window.__TEXBROWSER__.actions.downloadZip())]);
  const p = `${OUT}/project.zip`;
  await dl.saveAs(p);
  assert(fs.statSync(p).size > 1000, 'zip too small');
});

await step('new TikZ project fetches PGF from the package shelf', async () => {
  const t = await lastCompiledAt();
  await page.evaluate(() => window.__TEXBROWSER__.actions.createProject('TikZ test', 'tikz'));
  const s = await waitCompiled(t);
  assert(s.status !== 'failed' && s.pdf > 5000, `tikz status ${s.status}: ${s.diags.filter((d) => d.severity === 'error').map((d) => d.message).join('; ')}`);
  assert(s.fetched.includes('pgf'), `fetched ${s.fetched.join(',')}`);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/08-tikz.png` });
});

await step('XeLaTeX template compiles', async () => {
  const t = await lastCompiledAt();
  await page.evaluate(() => window.__TEXBROWSER__.actions.createProject('XeLaTeX test', 'xelatex'));
  const s = await waitCompiled(t);
  assert(s.status !== 'failed' && s.pdf > 3000, `xelatex status ${s.status}: ${s.diags.filter((d) => d.severity === 'error').map((d) => d.message).join('; ')}`);
});

await step('Elsevier author–year template compiles with its own v3.4 class', async () => {
  const t = await lastCompiledAt();
  await page.evaluate(() => window.__TEXBROWSER__.actions.createProject('Elsevier test', 'elsevier-harv'));
  const s = await waitCompiled(t);
  const errs = s.diags.filter((d) => d.severity === 'error').map((d) => d.message);
  assert(s.status !== 'failed' && !errs.length && s.pdf > 50000, `elsevier status ${s.status}: ${errs.join('; ')}`);
  const paths = await page.evaluate(() => window.__TEXBROWSER__.actions.workspace().paths());
  for (const f of ['main.tex', 'elsarticle.cls', 'elsarticle-harv.bst', 'elsarticle-num.bst']) assert(paths.includes(f), `missing ${f}: ${paths}`);
  const log = await page.evaluate(() => window.__TEXBROWSER__.store.getState().compile.result?.log ?? '');
  assert(log.includes('2024/04/04, 3.4'), 'not compiled with the template’s elsarticle 3.4');
});

await step('MDPI journal template compiles with its class, logos and APA references', async () => {
  const t = await lastCompiledAt();
  await page.evaluate(() => window.__TEXBROWSER__.actions.createProject('MDPI test', 'mdpi'));
  const s = await waitCompiled(t);
  assert(s.status !== 'failed' && s.pdf > 50000, `mdpi status ${s.status}: ${s.diags.filter((d) => d.severity === 'error').map((d) => d.message).join('; ')}`);
  assert(!s.diags.some((d) => d.severity === 'error'), `errors: ${s.diags.filter((d) => d.severity === 'error').map((d) => d.message).join('; ')}`);
  const files = await page.evaluate(() => {
    const ws = window.__TEXBROWSER__.actions.workspace();
    return ws.paths().map((p) => { const f = ws.get(p); return [p, f?.text !== undefined ? 'text' : f?.data ? `${f.data.length}B` : '?']; });
  });
  const byPath = Object.fromEntries(files);
  for (const p of ['main.tex', 'Definitions/mdpi.cls', 'Definitions/mdpi_apacite.sty', 'Definitions/journalnames.tex']) assert(byPath[p] === 'text', `${p}: ${byPath[p]}`);
  for (const p of ['Definitions/logo-mdpi.pdf', 'Definitions/logo-orcid.pdf']) assert(/^\d{4,}B$/.test(byPath[p] ?? ''), `${p} is not binary: ${byPath[p]}`);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/09-mdpi.png` });
});

await step('folders start closed and open only when clicked', async () => {
  const showPanel = (sidebar) => page.evaluate((v) => window.__TEXBROWSER__.store.setState({ sidebar: v }), sidebar);
  await showPanel('files');
  const tree = page.getByRole('tree');
  const clsVisible = () => tree.getByText('mdpi.cls', { exact: true }).count();
  await tree.getByText('Definitions', { exact: true }).waitFor();
  assert((await clsVisible()) === 0, 'Definitions/ opened by itself in a new project');
  await tree.getByText('Definitions', { exact: true }).click();
  await tree.getByText('mdpi.cls', { exact: true }).waitFor({ timeout: 3000 });
  // A folder the user opened stays open while they look at another sidebar panel.
  await showPanel('outline');
  await showPanel('files');
  await tree.getByText('mdpi.cls', { exact: true }).waitFor({ timeout: 3000 });
  // Reopening the project (as after a reload) starts closed again.
  const id = (await S()).projectId;
  const other = await page.evaluate(() => window.__TEXBROWSER__.store.getState().projects?.find?.((p) => p.name !== 'MDPI test')?.id);
  if (other) await page.evaluate((x) => window.__TEXBROWSER__.actions.openProject(x), other);
  await page.evaluate((x) => window.__TEXBROWSER__.actions.openProject(x), id);
  await page.waitForFunction((x) => window.__TEXBROWSER__.store.getState().project?.id === x, id);
  await tree.getByText('Definitions', { exact: true }).waitFor();
  assert((await clsVisible()) === 0, 'Definitions/ opened by itself after reopening the project');
});

await step('EPS figures are converted with Ghostscript and compile', async () => {
  await page.evaluate(() => window.__TEXBROWSER__.actions.createProject('EPS test', 'blank'));
  // Auto-compile is off in this suite: whether opening compiled or not, compile explicitly
  // once nothing is running.
  await page.waitForFunction(() => window.__TEXBROWSER__.store.getState().compile.status !== 'running');
  const t = await lastCompiledAt();
  await page.evaluate(() => {
    const ws = window.__TEXBROWSER__.actions.workspace();
    const eps = '%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 120 60\nnewpath 0 0 moveto 120 60 lineto 4 setlinewidth stroke\nshowpage\n';
    ws.writeFile('figures/plot.eps', new TextEncoder().encode(eps));
    ws.setText('main.tex', '\\documentclass{article}\n\\usepackage{graphicx}\n\\begin{document}\nA \\includegraphics[height=1cm]{figures/plot} B \\includegraphics[height=1cm]{figures/plot.eps}\n\\end{document}\n');
    window.__TEXBROWSER__.actions.compile({ reason: 'manual' });
  });
  const s = await waitCompiled(t);
  const errs = s.diags.filter((d) => d.severity === 'error').map((d) => d.message);
  assert(s.status !== 'failed' && !errs.length, `eps status ${s.status}: ${errs.join('; ')}`);
  const log = await page.evaluate(() => window.__TEXBROWSER__.store.getState().compile.result?.log ?? '');
  assert(log.includes('<use figures/plot-eps-converted-to.pdf>'), 'converted EPS not used');
});

await step('Open from GitHub starts a clean project; the first pull asks before mixing files', async () => {
  // A tiny public repository, served by a mock of the GitHub API (anonymous access).
  const repoFiles = { 'main.tex': '\\documentclass{article}\\begin{document}From GitHub.\\end{document}\n', 'refs.bib': '@misc{a, title={A}}\n' };
  const cors = { 'access-control-allow-origin': '*' };
  const json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify(body) });
  await page.route('https://api.github.com/**', (route) => {
    const u = new URL(route.request().url()).pathname;
    if (u === '/repos/octo/paper') return json(route, { owner: { login: 'octo' }, name: 'paper', full_name: 'octo/paper', private: false, default_branch: 'main', updated_at: '', description: null, permissions: { push: false } });
    if (u.endsWith('/git/ref/heads/main')) return json(route, { object: { sha: 'c1' } });
    if (u.endsWith('/git/commits/c1')) return json(route, { sha: 'c1', tree: { sha: 't1' } });
    if (u.endsWith('/git/trees/t1')) return json(route, { truncated: false, tree: Object.keys(repoFiles).map((path, i) => ({ path, type: 'blob', sha: `b${i}`, mode: '100644' })) });
    return route.fulfill({ status: 404, headers: cors, body: '{}' });
  });
  await page.route('https://raw.githubusercontent.com/**', (route) => {
    const name = decodeURIComponent(new URL(route.request().url()).pathname.split('/').slice(4).join('/'));
    return route.fulfill({ status: 200, headers: cors, body: repoFiles[name] ?? '' });
  });
  const paths = () => page.evaluate(() => window.__TEXBROWSER__.actions.workspace().paths().filter((p) => !p.endsWith('.keep')).sort());
  const project = () => page.evaluate(() => window.__TEXBROWSER__.store.getState().project);

  // 1. New project → From GitHub opens its own dialog and creates a project with only the repo's files.
  await page.evaluate(() => window.__TEXBROWSER__.store.setState({ dialog: { type: 'new-project' } }));
  await page.getByRole('button', { name: 'From GitHub' }).click();
  await page.getByRole('heading', { name: 'Open from GitHub' }).waitFor();
  await page.getByPlaceholder(/owner\/repo or a github.com URL/).fill('octo/paper');
  await page.getByRole('button', { name: 'Open as new project' }).click();
  await page.waitForFunction(() => window.__TEXBROWSER__.store.getState().project?.github?.repo === 'paper', null, { timeout: 10000 });
  assert(JSON.stringify(await paths()) === JSON.stringify(['main.tex', 'refs.bib']), `opened project has extra files: ${await paths()}`);

  // 2. Linking a template project and pulling asks first; "Use the repository's files" drops the template's.
  const linkAndPull = async (name) => {
    await page.evaluate((name) => window.__TEXBROWSER__.actions.createProject(name, 'welcome'), name);
    await page.waitForFunction((name) => window.__TEXBROWSER__.store.getState().project?.name === name, name);
    await page.evaluate(() => {
      window.__TEXBROWSER__.githubActions.linkRepository({ owner: 'octo', repo: 'paper', branch: 'main', path: '' });
      void window.__TEXBROWSER__.githubActions.pullFromGitHub();
    });
    await page.getByRole('heading', { name: 'Use the files from octo/paper?' }).waitFor();
  };
  await linkAndPull('Linked template (replace)');
  await page.getByRole('button', { name: /Use the repository/ }).click();
  await page.waitForFunction(() => window.__TEXBROWSER__.actions.workspace().paths().filter((p) => !p.endsWith('.keep')).length === 2, null, { timeout: 10000 });
  assert(JSON.stringify(await paths()) === JSON.stringify(['main.tex', 'refs.bib']), `template files left behind: ${await paths()}`);
  assert((await project()).github?.shas, 'project not marked as synced');
  assert(String(await page.evaluate(() => window.__TEXBROWSER__.actions.workspace().getText('main.tex'))).includes('From GitHub'), 'main.tex is not the repository version');

  // 3. "Keep both" merges instead.
  await linkAndPull('Linked template (merge)');
  await page.getByRole('button', { name: 'Keep both' }).click();
  await page.waitForFunction(() => window.__TEXBROWSER__.actions.workspace().paths().includes('refs.bib'), null, { timeout: 10000 });
  const merged = await paths();
  assert(merged.includes('references.bib') && merged.includes('refs.bib'), `merge lost files: ${merged}`);
  await page.unroute('https://api.github.com/**');
  await page.unroute('https://raw.githubusercontent.com/**');
});

await browser.close();
const real = errors.filter((e) => !/Download the React DevTools/.test(e));
if (real.length) console.log('console errors:\n  ' + real.slice(0, 10).join('\n  '));
console.log(failed ? `\n${failed} step(s) failed` : '\nall UI steps passed');
process.exit(failed ? 1 : 0);
