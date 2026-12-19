import { EditorSelection } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { act, fireEvent } from '@testing-library/react';
import { makeState } from '../lib/editorState';

/** The editor the app shows. */
export const view = () => EditorView.findFromDOM(document.querySelector('.cm-editor') as HTMLElement)!;
export const text = () => view().state.doc.toString();

/** Puts the caret or selection where a click or drag would, as the user. */
export function place(anchor: number, head = anchor) {
  act(() => view().dispatch({ selection: EditorSelection.range(anchor, head), userEvent: 'select.pointer' }));
}

/** Types over the selection, as the user. */
export function type(insert: string) {
  const v = view();
  act(() => v.dispatch(v.state.replaceSelection(insert), { userEvent: 'input.type' }));
}

export function key(k: string, mods: { ctrl?: boolean; shift?: boolean; alt?: boolean } = {}, target?: Element) {
  const code = /^[a-z]$/i.test(k) ? `Key${k.toUpperCase()}` : /^\d$/.test(k) ? `Digit${k}` : k;
  const keyCode = /^[a-z]$/i.test(k) ? k.toUpperCase().charCodeAt(0) : /^\d$/.test(k) ? k.charCodeAt(0) : { Enter: 13, Backspace: 8, Escape: 27 }[k];
  const t = target ?? view().contentDOM;
  act(() => void fireEvent.keyDown(t, {
    key: mods.shift && /^[a-z]$/.test(k) ? k.toUpperCase() : k, code, keyCode, which: keyCode, ctrlKey: !!mods.ctrl, shiftKey: !!mods.shift, altKey: !!mods.alt,
  }));
}

/** A standalone editor over `doc`, for testing commands. */
export function editor(doc: string, anchor = 0, head = anchor) {
  const v = new EditorView({ state: makeState(doc, { onDoc() {}, onMode() {} }), parent: document.body });
  v.dispatch({ selection: EditorSelection.range(anchor, head) });
  return v;
}
