import { zipSync, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { Workspace } from '../../src/state/workspace';
import { createSnapshot, snapshotFiles } from '../../src/storage/history';
import { projectZip, unzipProject } from '../../src/storage/local-disk';
import { decodeText, encodeText } from '../../src/utils/encoding';

/** `Université` in Latin-1: not valid UTF-8. */
const latin1 = Uint8Array.from(['U', 'n', 'i', 'v', 'e', 'r', 's', 'i', 't', 'é'].map((c) => c.charCodeAt(0)));

describe('text encodings', () => {
  it('round-trips every byte of a file that is not UTF-8', () => {
    const all = Uint8Array.from({ length: 256 }, (_, i) => i);
    const { text, encoding } = decodeText(all);
    expect(encoding).toBe('windows-1252');
    expect(encodeText(text, encoding)).toEqual(all);
  });

  it('leaves UTF-8 alone', () => {
    const bytes = new TextEncoder().encode('Université → ∑ 你好');
    expect(decodeText(bytes)).toEqual({ text: 'Université → ∑ 你好' });
    expect(encodeText('Université → ∑ 你好')).toEqual(bytes);
  });

  it('writes characters the encoding lacks as UTF-8 instead of dropping them', () => {
    expect(encodeText('é→', 'windows-1252')).toEqual(Uint8Array.from([0xe9, ...new TextEncoder().encode('→')]));
  });

  it('keeps Latin-1 through import, edit, reload, rename, history, zip and compile', async () => {
    const files = unzipProject(zipSync({ 'main.tex': latin1, 'b.tex': new TextEncoder().encode('é') }));
    expect(files.find((f) => f.path === 'main.tex')?.text).toBe('Université');
    const meta = await Workspace.create('L1', 'blank', files);
    let ws = await Workspace.open(meta.id);
    ws.setText('main.tex', 'Université é');
    ws.rename('main.tex', 'paper.tex');
    await ws.flush();
    ws = await Workspace.open(meta.id);
    const edited = Uint8Array.from([...latin1, 0x20, 0xe9]);
    const compiled = () => Object.fromEntries(ws.compileFiles().map((f) => [f.path, f.data]));
    expect(compiled()['paper.tex']).toEqual(edited);
    expect(compiled()['b.tex']).toBe('é');
    expect(unzipSync(projectZip(ws))['paper.tex']).toEqual(edited);
    const snap = await createSnapshot(ws, 'v', false);
    ws.setText('paper.tex', 'x');
    ws.replaceAll(await snapshotFiles(snap));
    expect(compiled()['paper.tex']).toEqual(edited);
  });
});
