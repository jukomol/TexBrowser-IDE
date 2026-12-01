import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CompileCancelledError, EngineClient } from '../../src/engine/EngineClient';

/** A stand-in for the compile worker: boots only when told to, records what it is sent. */
class FakeWorker {
  static all: FakeWorker[] = [];
  sent: { type: string; request?: { id: number } }[] = [];
  terminated = false;
  private onMessage: ((e: { data: unknown }) => void) | null = null;
  constructor() {
    FakeWorker.all.push(this);
  }
  addEventListener(type: string, fn: (e: { data: unknown }) => void) {
    if (type === 'message') this.onMessage = fn;
  }
  postMessage(msg: { type: string; request?: { id: number } }) {
    this.sent.push(msg);
  }
  terminate() {
    this.terminated = true;
  }
  reply(data: unknown) {
    this.onMessage?.({ data });
  }
  boot() {
    this.reply({ type: 'ready', info: { engine: 'test' } });
  }
}

const request = { files: [], mainFile: 'main.tex', engine: 'pdftex' as const, bibtex: 'auto' as const, makeindex: true, maxPasses: 5, haltOnError: false, synctex: true, clean: false, useShelf: true };

describe('EngineClient cancellation while the engine boots', () => {
  beforeEach(() => {
    FakeWorker.all = [];
    vi.stubGlobal('Worker', FakeWorker);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('cancels a compile that is still waiting for the engine to boot', async () => {
    const client = new EngineClient({ manifestUrl: 'm', shelfUrl: null });
    const compiling = client.compile(request);
    client.cancel(); // e.g. the user opened another project
    FakeWorker.all[0].boot();
    await expect(compiling).rejects.toBeInstanceOf(CompileCancelledError);
    // The cancelled compile never reached the worker.
    expect(FakeWorker.all[0].sent.some((m) => m.type === 'compile')).toBe(false);
  });

  it('never leaves a compile waiting on a worker that was torn down during boot', async () => {
    const client = new EngineClient({ manifestUrl: 'm', shelfUrl: null });
    const compiling = client.compile(request);
    client.configure({}); // restarts the worker before it ever said "ready"
    await expect(compiling).rejects.toBeInstanceOf(CompileCancelledError);
    expect(FakeWorker.all[0].terminated).toBe(true);

    // The next compile boots a fresh worker and goes through.
    const next = client.compile(request);
    const w = FakeWorker.all[1];
    w.boot();
    await vi.waitFor(() => expect(w.sent.some((m) => m.type === 'compile')).toBe(true));
    const id = w.sent.find((m) => m.type === 'compile')!.request!.id;
    w.reply({ type: 'result', result: { id, status: 'success' } });
    await expect(next).resolves.toMatchObject({ status: 'success' });
  });
});
