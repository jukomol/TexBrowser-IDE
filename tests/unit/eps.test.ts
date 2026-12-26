import { describe, expect, it } from 'vitest';
import { normaliseEps } from '../../src/engine/eps';

const enc = (s: string) => new TextEncoder().encode(s);
const run = (s: string) => new TextDecoder().decode(normaliseEps(enc(s)));

describe('normaliseEps', () => {
  it('moves a bounding box declared at the end into the header', () => {
    const out = run('%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: (atend)\n0 0 moveto\n%%Trailer\n%%BoundingBox: 69 30 587 378\n%%EOF\n');
    expect(out.split('\n')[1]).toBe('%%BoundingBox: 69 30 587 378');
  });
  it('uses the integer box, as epstopdf does', () => {
    expect(run('%!PS-Adobe-3.0 EPSF-3.0\r%%BoundingBox: 0 0 451 285\r%%HiResBoundingBox: 0 0 450.7 284.1\r')).not.toContain('%%HiResBoundingBox');
  });
  it('marks plain PostScript headers as EPS so that they are cropped', () => {
    expect(run('%!PS-Adobe-2.0\n%%BoundingBox: 0 0 5 5\n')).toBe('%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 5 5\n');
  });
  it('extracts the PostScript part of a DOS EPS file and leaves ordinary files alone', () => {
    const ps = enc('%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 5 5\n');
    const dos = new Uint8Array(32 + ps.length + 4);
    dos.set([0xc5, 0xd0, 0xd3, 0xc6]);
    new DataView(dos.buffer).setUint32(4, 32, true);
    new DataView(dos.buffer).setUint32(8, ps.length, true);
    dos.set(ps, 32);
    expect(new TextDecoder().decode(normaliseEps(dos))).toBe(new TextDecoder().decode(ps));
    expect(normaliseEps(ps)).toBe(ps);
  });
});
