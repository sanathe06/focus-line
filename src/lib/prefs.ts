import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { modeField } from './livePreview';

/** How much the line being typed on grows, and whether it stays centered. */
export interface Prefs {
  grow: number;
  typewriter: boolean;
}

export const GROW_MIN = 1;
export const GROW_MAX = 2.5;
const KEY = 'zen-prefs';

export function loadPrefs(): Prefs {
  const fallback: Prefs = { grow: 1.85, typewriter: true };
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>;
    const grow = typeof p.grow === 'number' ? Math.min(GROW_MAX, Math.max(GROW_MIN, p.grow)) : fallback.grow;
    return { grow, typewriter: typeof p.typewriter === 'boolean' ? p.typewriter : fallback.typewriter };
  } catch {
    return fallback;
  }
}

export const savePrefs = (p: Prefs) => localStorage.setItem(KEY, JSON.stringify(p));

/** Read by the editor on each keystroke; the app keeps it current. */
export const live: Prefs = loadPrefs();

const center = (view: EditorView) => {
  const s = view.state;
  if (!live.typewriter || s.field(modeField) !== 'edit') return;
  view.dispatch({ effects: EditorView.scrollIntoView(s.selection.main.head, { y: 'center' }) });
};

/** Typewriter scrolling: while typing or moving with the keyboard, the caret's
 *  line stays in the middle and the page moves under it. Clicks don't scroll. */
export const typewriter = [
  EditorState.transactionExtender.of((tr) => {
    if (!live.typewriter || tr.isUserEvent('select.pointer')) return null;
    const byUser = tr.docChanged
      ? ['input', 'delete', 'undo', 'redo', 'move'].some((e) => tr.isUserEvent(e))
      : !!tr.selection && tr.isUserEvent('select');
    if (!byUser) return null;
    return { effects: EditorView.scrollIntoView(tr.newSelection.main.head, { y: 'center' }) };
  }),
  // the line grows after the scroll was measured, so center it again once it has
  EditorView.domEventHandlers({
    transitionend(e, view) {
      if ((e.target as Element).classList?.contains('is-active') && view.hasFocus) center(view);
    },
  }),
];
