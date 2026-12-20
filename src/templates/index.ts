/**
 * Project templates. Source files live in ./files/<template>/… and are loaded on
 * demand when a project is created (the MDPI class files alone are ~500 KB), so
 * they stay out of the main bundle. Sample images are drawn on a canvas at
 * creation time; the few binary assets a template needs as-is (the MDPI logos)
 * are PDFs, inlined into their own lazy chunk.
 */
import type { TexEngine } from '../engine/protocol';

type Loaders<T> = Record<string, () => Promise<T>>;
const TEXT = import.meta.glob(['./files/**/*', '!./files/**/*.pdf'], { query: '?raw', import: 'default' }) as Loaders<string>;
const BINARY = import.meta.glob('./files/**/*.pdf', { query: '?inline', import: 'default' }) as Loaders<string>;

export interface TemplateInfo {
  id: string;
  name: string;
  description: string;
  emoji: string;
  engine: TexEngine;
  mainFile: string;
  tags: string[];
  /** Images generated at creation time: path → chart title. */
  images?: Record<string, string>;
  /** Also take the files of this template folder (this template's own files win). */
  shares?: string;
}

export const TEMPLATES: TemplateInfo[] = [
  { id: 'welcome', name: 'Welcome tour', emoji: '👋', engine: 'pdftex', mainFile: 'main.tex', tags: ['Start here'],
    description: 'A guided tour: slash commands, math, figures, tables and citations.',
    images: { 'images/sample-chart.png': 'Compile time per pass' } },
  { id: 'blank', name: 'Blank document', emoji: '📄', engine: 'pdftex', mainFile: 'main.tex', tags: ['Minimal'],
    description: 'An empty article — just start writing.' },
  { id: 'paper', name: 'Research paper', emoji: '🔬', engine: 'pdftex', mainFile: 'main.tex', tags: ['Academic'],
    description: 'Abstract, theorems, figures, booktabs tables, natbib and cleveref.',
    images: { 'figures/results.png': 'Accuracy by method' } },
  { id: 'mdpi', name: 'MDPI journal article', emoji: '📰', engine: 'pdftex', mainFile: 'main.tex', tags: ['Academic', 'Journal'],
    description: 'Official MDPI manuscript template (APA). Set your journal in \\documentclass.' },
  { id: 'elsevier', name: 'Elsevier (numbered)', emoji: '📘', engine: 'pdftex', mainFile: 'main.tex', tags: ['Academic', 'Journal'],
    description: 'Elsevier’s elsarticle class (v3.4). Citations look like [1].' },
  { id: 'elsevier-harv', name: 'Elsevier (author–year)', emoji: '📙', engine: 'pdftex', mainFile: 'main.tex', tags: ['Academic', 'Journal'],
    description: 'Elsevier’s elsarticle class (v3.4). Citations look like (Lamport, 1994).', shares: 'elsevier' },
  { id: 'thesis', name: 'Thesis / report', emoji: '🎓', engine: 'pdftex', mainFile: 'main.tex', tags: ['Academic', 'Multi-file'],
    description: 'Title page, front matter, chapters in separate files, appendix, bibliography.' },
  { id: 'beamer', name: 'Beamer slides', emoji: '📽️', engine: 'pdftex', mainFile: 'main.tex', tags: ['Presentation'],
    description: '16:9 Madrid theme with overlays, blocks and columns.' },
  { id: 'homework', name: 'Math homework', emoji: '📐', engine: 'pdftex', mainFile: 'main.tex', tags: ['Education'],
    description: 'Problems and solutions with amsthm, enumitem and fancyhdr.' },
  { id: 'cv', name: 'Résumé / CV', emoji: '💼', engine: 'pdftex', mainFile: 'main.tex', tags: ['Career'],
    description: 'A clean one-page CV built with titlesec and enumitem.' },
  { id: 'letter', name: 'Formal letter', emoji: '✉️', engine: 'pdftex', mainFile: 'main.tex', tags: ['Correspondence'],
    description: 'The classic letter class with address and signature.' },
  { id: 'tikz', name: 'TikZ & PGFPlots', emoji: '📈', engine: 'pdftex', mainFile: 'main.tex', tags: ['Graphics', 'On-demand packages'],
    description: 'Flowcharts and plots — packages are fetched on demand and cached offline.' },
  { id: 'xelatex', name: 'XeLaTeX + fontspec', emoji: '🔤', engine: 'xetex', mainFile: 'main.tex', tags: ['Unicode', 'Fonts'],
    description: 'Native Unicode input and OpenType fonts with the XeTeX engine.' },
];

/** Load a template's files from one of the globs above: relative path → contents. */
async function loadFiles<T>(loaders: Loaders<T>, id: string): Promise<[string, T][]> {
  const prefix = `./files/${id}/`;
  const entries = Object.entries(loaders).filter(([key]) => key.startsWith(prefix));
  return Promise.all(entries.map(async ([key, load]) => [key.slice(prefix.length), await load()] as [string, T]));
}

/** Bytes of a `data:` URL (how Vite inlines binary assets). */
export function dataUrlBytes(url: string): Uint8Array {
  const comma = url.indexOf(',');
  const meta = url.slice(0, comma);
  const body = url.slice(comma + 1);
  if (!meta.endsWith(';base64')) return new TextEncoder().encode(decodeURIComponent(body));
  return Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
}

/** Draw a small bar chart and return it as PNG bytes. */
export async function drawSampleChart(title: string): Promise<Uint8Array> {
  const w = 640;
  const h = 400;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#1f2937';
  g.font = 'bold 24px sans-serif';
  g.fillText(title, 32, 44);
  const values = [0.42, 0.68, 0.55, 0.83, 0.74, 0.95];
  const labels = ['A', 'B', 'C', 'D', 'E', 'F'];
  const base = h - 50;
  const bw = 70;
  values.forEach((v, i) => {
    const x = 48 + i * 95;
    const bh = v * (h - 130);
    const grad = g.createLinearGradient(0, base - bh, 0, base);
    grad.addColorStop(0, '#6d5dfc');
    grad.addColorStop(1, '#22d3ee');
    g.fillStyle = grad;
    g.beginPath();
    g.roundRect(x, base - bh, bw, bh, 8);
    g.fill();
    g.fillStyle = '#374151';
    g.font = '18px sans-serif';
    g.fillText(labels[i], x + bw / 2 - 6, base + 28);
  });
  g.strokeStyle = '#9ca3af';
  g.beginPath();
  g.moveTo(32, base + 0.5);
  g.lineTo(w - 24, base + 0.5);
  g.stroke();
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Canvas export failed'))), 'image/png'),
  );
  return new Uint8Array(await blob.arrayBuffer());
}

export async function templateFiles(id: string): Promise<{ path: string; text?: string; data?: Uint8Array }[]> {
  const t = TEMPLATES.find((x) => x.id === id) ?? TEMPLATES[1];
  const ids = t.shares ? [t.shares, t.id] : [t.id];
  const load = async (loaders: typeof TEXT) => {
    // Later folders win: a template's own files replace the shared ones of the same path.
    const merged = new Map<string, string>();
    for (const id of ids) for (const [path, v] of await loadFiles(loaders, id)) merged.set(path, v);
    return [...merged];
  };
  const [texts, binaries] = await Promise.all([load(TEXT), load(BINARY)]);
  const files: { path: string; text?: string; data?: Uint8Array }[] = [
    ...texts.map(([path, text]) => ({ path, text })),
    ...binaries.map(([path, url]) => ({ path, data: dataUrlBytes(url) })),
  ];
  for (const [path, title] of Object.entries(t.images ?? {})) {
    try {
      files.push({ path, data: await drawSampleChart(title) });
    } catch {
      /* canvas unavailable (tests) — skip the sample image */
    }
  }
  return files;
}
