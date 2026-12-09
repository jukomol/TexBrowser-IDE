/**
 * Window-wide tracking of files being dragged in from the operating system.
 *
 * Only the file tree in the sidebar accepts dropped files. This module
 *  - tells components whether a file drag is in progress (so the sidebar can
 *    light up as the drop target), and
 *  - stops a drop anywhere else from doing something surprising: the browser
 *    would otherwise open the file in place of the IDE, and Monaco would paste
 *    its name into the editor.
 *
 * "In progress" counts dragenter/dragleave pairs across the window: every
 * element the pointer enters is also left, so the count only returns to zero
 * when the drag leaves the window or is cancelled (Esc), and a drop or dragend
 * resets it. It must not depend on `dragover` arriving at a steady rate: with
 * the mouse held still, browsers fire it only every ~350 ms (the HTML spec's
 * pace), and a short heartbeat switched the drop zone off and on three times a
 * second while the user was aiming. A long fallback timeout still clears the
 * state if a browser ever loses a dragleave, so the highlight cannot get stuck.
 */
import { useSyncExternalStore } from 'react';

/** Elements that accept dropped files carry this attribute (see FileTree). */
export const DROP_ZONE_ATTR = 'data-file-drop-zone';

/** Clear the state if no drag event at all arrives for this long (a lost dragleave). */
export const DRAG_FALLBACK_MS = 3000;
let active = false;
let depth = 0; // elements entered minus elements left
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function setActive(next: boolean) {
  clearTimeout(timer);
  if (next) timer = setTimeout(() => end(), DRAG_FALLBACK_MS);
  else depth = 0;
  if (active === next) return;
  active = next;
  for (const l of listeners) l();
}
const end = () => setActive(false);

const carriesFiles = (e: DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files');
const inDropZone = (e: DragEvent) => e.target instanceof Element && !!e.target.closest(`[${DROP_ZONE_ATTR}]`);

let installed = false;

/** Install the window listeners once (idempotent). */
export function installFileDragGuard() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  // Capture phase: runs before Monaco or any other element sees the event.
  window.addEventListener(
    'dragenter',
    (e) => {
      if (!carriesFiles(e)) return;
      depth++;
      setActive(true);
    },
    true,
  );
  window.addEventListener(
    'dragleave',
    () => {
      if (!active) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) end(); // left the window, or Esc
    },
    true,
  );
  window.addEventListener(
    'dragover',
    (e) => {
      if (!carriesFiles(e)) return;
      setActive(true); // also restarts the fallback timer
      if (!inDropZone(e)) {
        e.preventDefault(); // cancelling with dropEffect "none" forbids the drop here
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'none';
        e.stopPropagation();
      }
    },
    true,
  );
  window.addEventListener(
    'drop',
    (e) => {
      if (!carriesFiles(e)) return;
      end();
      if (!inDropZone(e)) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true,
  );
  window.addEventListener('dragend', end, true);
}

/** Whether files from the OS are being dragged over the window right now. */
export const isFileDragActive = () => active;

/** Call `fn` whenever that changes; returns the unsubscribe function. */
export function onFileDragChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** True while files from the OS are being dragged over the window. */
export function useFileDragActive(): boolean {
  return useSyncExternalStore(onFileDragChange, isFileDragActive, () => false);
}
