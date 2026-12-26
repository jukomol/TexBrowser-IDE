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
import { encodeText } from '../utils/encoding';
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

/**
 * Give Ghostscript the bounding box the way epstopdf reads it, so figures get the same
 * size and position as on a desktop TeX Live. -dEPSCrop alone goes wrong here:
 * it ignores a box declared at the end of the file ("(atend)": IDL, gnuplot, Origin…),
 * leaving the figure on a full page, and it prefers %%HiResBoundingBox.
 */
export function normaliseEps(data: Uint8Array): Uint8Array {
  let eps = data;
  if (data[0] === 0xc5 && data[1] === 0xd0 && data[2] === 0xd3 && data[3] === 0xc6) {
    // DOS EPS: a binary header with the offset and length of the PostScript part.
    const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
    eps = data.subarray(v.getUint32(4, true), v.getUint32(4, true) + v.getUint32(8, true));
  }
  const text = new TextDecoder('windows-1252').decode(eps);
  let out = text.replace(/(^|[\r\n])%%HiResBoundingBox:/g, '$1%%hiresboundingbox:');
  const atEnd = /(^|[\r\n])%%BoundingBox:[ \t]*\(atend\)/.exec(out);
  if (atEnd) {
    const boxes = [...out.matchAll(/(?:^|[\r\n])%%BoundingBox:[ \t]*(-?[\d.]+(?:[ \t]+-?[\d.]+){3})/g)];
    const box = boxes.at(-1)?.[1]; // the file's own trailer comes after those of embedded figures
    if (box) out = out.slice(0, atEnd.index) + `${atEnd[1]}%%BoundingBox: ${box}` + out.slice(atEnd.index + atEnd[0].length);
  }
  // Ghostscript crops only files whose first line says EPSF; graphicx treats every .eps as one.
  out = out.replace(/^%!PS(?![^\r\n]*EPSF)[^\r\n]*/, '%!PS-Adobe-3.0 EPSF-3.0');
  return out === text ? eps : encodeText(out, 'windows-1252');
}

/** Convert one EPS file to a PDF cropped to its bounding box. Throws with Ghostscript's message. */
export async function epsToPdf(data: Uint8Array, onProgress?: (loaded: number, total: number) => void): Promise<Uint8Array> {
  const m = await loadGhostscript(onProgress);
  messages.length = 0;
  m.FS.writeFile('/in.eps', normaliseEps(data));
  try {
    m.FS.unlink('/out.pdf');
  } catch {
    /* no previous output */
  }
  let code: number;
  try {
    code = m.callMain(['-q', '-dSAFER', '-dBATCH', '-dNOPAUSE', '-dEPSCrop', '-dAutoRotatePages=/None', '-sDEVICE=pdfwrite', '-sOutputFile=/out.pdf', '/in.eps']);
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
