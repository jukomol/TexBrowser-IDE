/**
 * EPS figures in the browser: Ghostscript (WebAssembly) converts them to PDF.
 *
 * pdfTeX cannot include EPS. On a desktop TeX Live, graphicx converts it on the
 * fly with epstopdf through shell escape, which the browser engine cannot run.
 * Journal templates (MDPI's logos) and many figures are EPS, so the compile
 * worker converts every .eps file in the project to `<name>-eps-converted-to.pdf`,
 * the file epstopdf would have made, and TeX picks it up from there (see
 * EPS_GRAPHICS_CFG). Ghostscript (~15 MB) is fetched the first time a project
 * contains an EPS file and kept in CacheStorage for offline use.
 *
 * Ghostscript is © Artifex Software, AGPL-3.0; it runs unmodified as a separate
 * program. Source: https://github.com/ArtifexSoftware/ghostpdl and the build at
 * https://github.com/okathira/ghostpdl-wasm.
 */
import type { GhostscriptModule } from '@okathira/ghostpdl-wasm';
import gsWasmUrl from '@okathira/ghostpdl-wasm/gs.wasm?url';
import { cachedFetch } from './cache';

export const GS_CACHE = 'texbrowser-ghostscript-v1';

/** epstopdf's name for the converted file: figures/plot.eps → figures/plot-eps-converted-to.pdf. */
export const epsOutputPath = (path: string) => path.replace(/\.eps$/i, '-eps-converted-to.pdf');

/**
 * A graphics.cfg placed beside the main file when the project has EPS files: the
 * standard configuration, plus epstopdf-base, which maps `x.eps` (and `x` when no
 * PDF/PNG/JPEG exists) to `x-eps-converted-to.pdf`. Without shell escape it does
 * not try to convert anything; it only uses the files converted here.
 */
export const EPS_GRAPHICS_CFG = (systemCfg: string) => `% Written by TexBrowser IDE because this project has EPS figures (see src/engine/eps.ts).
\\input{${systemCfg}}
\\AtEndOfPackage{\\RequirePackage{grfext}\\RequirePackage{epstopdf-base}}
`;

let gs: Promise<GhostscriptModule> | null = null;
const messages: string[] = [];

function loadGhostscript(onProgress?: (loaded: number, total: number) => void): Promise<GhostscriptModule> {
  gs ??= (async () => {
    const [{ default: factory }, res] = await Promise.all([
      import('@okathira/ghostpdl-wasm'),
      cachedFetch(gsWasmUrl, GS_CACHE, { immutable: true, onProgress }),
    ]);
    const wasmBinary = await res.arrayBuffer();
    return factory({ wasmBinary, print: () => undefined, printErr: (s: string) => messages.push(s) } as Partial<GhostscriptModule>);
  })();
  gs.catch(() => (gs = null)); // a failed download can be retried on the next compile
  return gs;
}

/** Convert one EPS file to a PDF cropped to its bounding box. Throws with Ghostscript's message. */
export async function epsToPdf(data: Uint8Array, onProgress?: (loaded: number, total: number) => void): Promise<Uint8Array> {
  const m = await loadGhostscript(onProgress);
  messages.length = 0;
  m.FS.writeFile('/in.eps', data);
  try {
    m.FS.unlink('/out.pdf');
  } catch {
    /* no previous output */
  }
  let code: number;
  try {
    code = m.callMain(['-q', '-dSAFER', '-dBATCH', '-dNOPAUSE', '-dEPSCrop', '-sDEVICE=pdfwrite', '-sOutputFile=/out.pdf', '/in.eps']);
  } catch (e) {
    code = -1;
    messages.push(String(e));
  }
  if (code !== 0) {
    const why = messages.map((s) => s.trim()).filter(Boolean).slice(-2).join(' ');
    throw new Error(why || `Ghostscript exited with code ${code}`);
  }
  return m.FS.readFile('/out.pdf');
}
