import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DRAG_FALLBACK_MS, installFileDragGuard, isFileDragActive, onFileDragChange } from '../../src/utils/file-drag';

/** Fire a drag event carrying OS files at `target`, as the browser would. */
function fire(type: string, target: EventTarget) {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, 'dataTransfer', { value: { types: ['Files'], dropEffect: 'copy' } });
  target.dispatchEvent(e);
}

describe('file drag state', () => {
  let a: HTMLElement;
  let b: HTMLElement;
  let changes: number;
  let off: () => void;

  beforeAll(() => installFileDragGuard());
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '<div id="a"></div><div id="b"></div>';
    a = document.getElementById('a')!;
    b = document.getElementById('b')!;
    changes = 0;
    off = onFileDragChange(() => changes++);
  });
  afterEach(() => {
    fire('drop', a); // leave the module idle for the next test
    off();
    vi.useRealTimers();
  });

  it('stays on while the pointer is held still (dragover only every ~350 ms)', () => {
    fire('dragenter', a);
    expect(isFileDragActive()).toBe(true);
    for (let t = 0; t < 5000; t += 400) {
      vi.advanceTimersByTime(400);
      fire('dragover', a);
      expect(isFileDragActive(), `at ${t} ms`).toBe(true);
    }
    // One switch on, and no flashing off and on again.
    expect(changes).toBe(1);
  });

  it('stays on while moving between elements, and ends when the drag leaves the window', () => {
    fire('dragenter', a);
    fire('dragenter', b); // the browser enters the new element before leaving the old one
    fire('dragleave', a);
    expect(isFileDragActive()).toBe(true);
    fire('dragleave', b); // out of the window, or Esc
    expect(isFileDragActive()).toBe(false);
    expect(changes).toBe(2);
  });

  it('ends on drop and starts again on the next drag', () => {
    fire('dragenter', a);
    fire('drop', a);
    expect(isFileDragActive()).toBe(false);
    fire('dragenter', b);
    expect(isFileDragActive()).toBe(true);
  });

  it('clears itself if a browser loses the final dragleave', () => {
    fire('dragenter', a);
    vi.advanceTimersByTime(DRAG_FALLBACK_MS + 1);
    expect(isFileDragActive()).toBe(false);
  });
});
