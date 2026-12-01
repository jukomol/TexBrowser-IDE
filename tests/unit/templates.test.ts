import { describe, expect, it } from 'vitest';
import { TEMPLATES, dataUrlBytes, templateFiles } from '../../src/templates';

describe('templates', () => {
  it('every template loads and contains its main file', async () => {
    for (const t of TEMPLATES) {
      const files = await templateFiles(t.id);
      expect(files.some((f) => f.path === t.mainFile && f.text), t.id).toBe(true);
    }
  });

  it('MDPI ships its class, styles and logos (as PDF)', async () => {
    const files = await templateFiles('mdpi');
    const byPath = new Map(files.map((f) => [f.path, f]));
    for (const p of ['main.tex', 'Definitions/mdpi.cls', 'Definitions/mdpi_apacite.sty', 'Definitions/mdpi_apacite.bst',
      'Definitions/mdpi.bst', 'Definitions/mdpi_chicago.bst', 'Definitions/journalnames.tex', 'Definitions/unicode.tex']) {
      expect(byPath.get(p)?.text, p).toBeTruthy();
    }
    for (const p of ['Definitions/logo-mdpi.pdf', 'Definitions/logo-updates.pdf', 'Definitions/logo-orcid.pdf']) {
      const data = byPath.get(p)?.data;
      expect(data, p).toBeInstanceOf(Uint8Array);
      expect(String.fromCharCode(...data!.slice(0, 5)), p).toBe('%PDF-');
    }
    // The browser engine cannot convert EPS (no shell escape): nothing may ask for it.
    expect(byPath.get('Definitions/mdpi.cls')!.text).not.toMatch(/\.eps\}/);
    expect(files.some((f) => f.path.endsWith('.eps'))).toBe(false);
    expect(byPath.get('main.tex')!.text).toMatch(/^\\documentclass\[apajournal,article,submit,moreauthors\]\{Definitions\/mdpi\}/m);
  });

  it('decodes data: URLs', () => {
    expect(Array.from(dataUrlBytes('data:application/pdf;base64,JVBERg=='))).toEqual([37, 80, 68, 70]);
    expect(new TextDecoder().decode(dataUrlBytes('data:text/plain,a%20b'))).toBe('a b');
  });
});
