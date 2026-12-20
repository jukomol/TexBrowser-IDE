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

  it('MDPI class and Unicode table do not depend on anything that is not loaded', async () => {
    const files = await templateFiles('mdpi');
    const text = (p: string) => files.find((f) => f.path === p)!.text!;
    const cls = text('Definitions/mdpi.cls');
    // Journal logos are not part of the author template: optional, never "File not found".
    expect(cls).not.toMatch(/\\includegraphics(\[[^\]]*\])?\{Definitions\/\\@journal-logo\}/);
    expect(cls).toMatch(/\\mdpi@optionallogo\{height=1.2cm\}\{Definitions\/\\@journal-logo\}/);
    // The APA sample references keep compiling with numbered and Chicago journals.
    expect(cls).toContain('\\providecommand{\\BBA}');
    expect(cls).toContain('\\let\\mdpi@natbibciteauthoryear\\citeauthoryear');
    // unicode.tex used commands from packages nobody loaded (phonetic, tipa, stmaryrd).
    const uni = text('Definitions/unicode.tex').split('\n').filter((l) => !l.trimStart().startsWith('%')).join('\n');
    for (const cmd of ['\\schwa}', '\\m{', '\\B{', '\\varw', '\\textrts', '\\textlhookx']) expect(uni, cmd).not.toContain(cmd);
    expect(uni).toContain('\\RequirePackage[safe]{tipa}');
  });

  it('Elsevier templates share the v3.4 class and styles; each has its own citation style', async () => {
    for (const [id, option] of [['elsevier', '[preprint,12pt]'], ['elsevier-harv', '[preprint,12pt,authoryear]']]) {
      const files = await templateFiles(id);
      const text = (p: string) => files.find((f) => f.path === p)?.text;
      expect(text('elsarticle.cls'), id).toContain('\\def\\RCSversion{3.4}');
      for (const bst of ['elsarticle-num.bst', 'elsarticle-harv.bst', 'elsarticle-num-names.bst']) expect(text(bst), `${id}: ${bst}`).toBeTruthy();
      expect(text('main.tex'), id).toContain(`\\documentclass${option}{elsarticle}`);
      expect(files.filter((f) => f.path === 'main.tex')).toHaveLength(1);
    }
  });

  it('decodes data: URLs', () => {
    expect(Array.from(dataUrlBytes('data:application/pdf;base64,JVBERg=='))).toEqual([37, 80, 68, 70]);
    expect(new TextDecoder().decode(dataUrlBytes('data:text/plain,a%20b'))).toBe('a b');
  });
});
