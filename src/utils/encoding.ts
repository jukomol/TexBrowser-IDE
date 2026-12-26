/**
 * Text encodings of project files.
 *
 * Text is edited as strings and written as UTF-8. Older LaTeX sources are often
 * Latin-1 (`\usepackage[latin1]{inputenc}`): those files remember their encoding, so
 * TeX, downloads and GitHub get the bytes the document declares, not a UTF-8 version.
 *
 * Windows-1252 is the one legacy encoding we need: it extends Latin-1, and the
 * decoder maps every byte to its own character, so a file in any other 8-bit
 * encoding (Latin-2, KOI8-R…) still round-trips byte for byte, even though its
 * accented letters look wrong in the editor.
 */
export type LegacyEncoding = 'windows-1252';

const utf8 = new TextEncoder();
let toByte: Map<string, number> | null = null;

function byteMap(): Map<string, number> {
  if (!toByte) {
    const chars = new TextDecoder('windows-1252').decode(Uint8Array.from({ length: 256 }, (_, i) => i));
    toByte = new Map([...chars].map((c, i) => [c, i]));
  }
  return toByte;
}

/** Decode a text file; `encoding` is set only when it is not valid UTF-8. */
export function decodeText(bytes: Uint8Array): { text: string; encoding?: LegacyEncoding } {
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch {
    return { text: new TextDecoder('windows-1252').decode(bytes), encoding: 'windows-1252' };
  }
}

/** The bytes of a text file. Characters its legacy encoding lacks are written as UTF-8. */
export function encodeText(text: string, encoding?: LegacyEncoding): Uint8Array {
  if (!encoding) return utf8.encode(text);
  const map = byteMap();
  const out: number[] = [];
  for (const c of text) {
    const b = map.get(c);
    if (b !== undefined) out.push(b);
    else out.push(...utf8.encode(c));
  }
  return Uint8Array.from(out);
}
