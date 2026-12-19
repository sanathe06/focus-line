import { Transaction } from '@codemirror/state';
import { EditorView, ViewPlugin, ViewUpdate } from '@codemirror/view';
import { modeField } from './livePreview';

/** How much the line being typed on grows, whether it stays centered,
 *  and whether the other lines blur while typing. */
export interface Prefs {
  grow: number;
  typewriter: boolean;
  focus: boolean;
}

export const GROW_MIN = 1;
export const GROW_MAX = 2.5;
const KEY = 'zen-prefs';
const defaults: Prefs = { grow: 1.85, typewriter: true, focus: true };

export function loadPrefs(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>;
    const flag = (k: 'typewriter' | 'focus') => (typeof p[k] === 'boolean' ? p[k] : defaults[k]);
    const grow = typeof p.grow === 'number' ? Math.min(GROW_MAX, Math.max(GROW_MIN, p.grow)) : defaults.grow;
    return { grow, typewriter: flag('typewriter'), focus: flag('focus') };
  } catch {
    return { ...defaults };
  }
}

export const savePrefs = (p: Prefs) => localStorage.setItem(KEY, JSON.stringify(p));

/** Read by the editor on each keystroke; the app keeps it current. */
export const live: Prefs = loadPrefs();

/** Share of the remaining distance moved each frame. */
const EASE = 0.16;
/** Longer than a line's size transition. */
const SETTLE_MS = 400;
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** Typing, deleting or moving with the keyboard; not clicks, which leave the page where it is. */
const byKeyboard = (tr: Transaction) => {
  if (tr.isUserEvent('select.pointer')) return false;
  if (tr.docChanged) return ['input', 'delete', 'undo', 'redo', 'move'].some((e) => tr.isUserEvent(e));
  return !!tr.selection && tr.isUserEvent('select');
};

/** Typewriter scrolling: while typing or moving with the keyboard, the caret's
 *  line glides to the middle of the window and the page moves under it. */
export const typewriter = ViewPlugin.fromClass(
  class {
    frame = 0;

    constructor(readonly view: EditorView) {}

    update(u: ViewUpdate) {
      if (u.transactions.some(byKeyboard)) this.center();
    }

    /** Glide until this time, while the lines finish growing and shrinking. */
    until = 0;

    center() {
      if (!live.typewriter || this.view.state.field(modeField) !== 'edit') return;
      this.until = performance.now() + SETTLE_MS;
      this.frame ||= requestAnimationFrame(this.step);
    }

    /** Each frame, moves part of the way to where the caret's line is centered. The
     *  target is read again every frame, so a line still growing doesn't cause an overshoot. */
    step = (now: number) => {
      const v = this.view;
      const caret = v.coordsAtPos(v.state.selection.main.head);
      if (!caret) {
        this.frame = 0;
        return;
      }
      const box = v.scrollDOM.getBoundingClientRect();
      const d = (caret.top + caret.bottom) / 2 - (box.top + box.height / 2);
      v.scrollDOM.scrollTop += reducedMotion() || Math.abs(d) < 1 ? d : d * EASE;
      this.frame = now < this.until || Math.abs(d) > 1 ? requestAnimationFrame(this.step) : 0;
      if (now > this.until + SETTLE_MS) this.stop();
    };

    stop() {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }

    destroy() {
      this.stop();
    }
  },
  {
    eventHandlers: {
      // scrolling by hand stops a glide
      wheel() {
        this.stop();
      },
    },
  },
);
