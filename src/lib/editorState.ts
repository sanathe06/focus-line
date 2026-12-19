import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { EditorState, Prec } from '@codemirror/state';
import { search, searchKeymap, searchPanelOpen } from '@codemirror/search';
import { drawSelection, EditorView, keymap, placeholder } from '@codemirror/view';
import { editOnInput, livePreview, Mode, modeClass, modeField, setMode } from './livePreview';
import { typewriter } from './prefs';
import { zenKeymap } from './shortcuts';
import { suggestions } from './suggest';

export interface Handlers {
  onDoc(text: string): void;
  onMode(mode: Mode): void;
}

/** Keys the app uses, taken from CodeMirror's defaults: Ctrl / shows the shortcuts. */
const APP_KEYS = new Set(['Mod-/', 'Alt-A', 'Shift-Alt-a']);

/** Esc goes back to preview, unless it is closing the search panel. */
const escape = keymap.of([
  {
    key: 'Escape',
    run: (view) => {
      if (searchPanelOpen(view.state) || view.state.field(modeField) !== 'edit') return false;
      view.dispatch({ effects: setMode.of('preview') });
      return true;
    },
  },
]);

/** An editor state for one file: its text, selection and undo history. */
export function makeState(doc: string, handlers: Handlers, caret?: number): EditorState {
  const state = EditorState.create({
    doc,
    extensions: [
      history(),
      drawSelection(),
      EditorView.lineWrapping,
      markdown({ base: markdownLanguage }),
      search({ top: true }),
      placeholder('Type here. Start a line with # for a heading.'),
      modeField,
      editOnInput,
      modeClass,
      livePreview,
      typewriter,
      suggestions,
      escape,
      Prec.high(keymap.of(zenKeymap)),
      keymap.of([...searchKeymap, ...historyKeymap, ...defaultKeymap.filter((k) => !APP_KEYS.has(k.key ?? ''))]),
      EditorView.contentAttributes.of({ 'aria-label': 'Document', spellcheck: 'true' }),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) handlers.onDoc(u.state.doc.toString());
        const mode = u.state.field(modeField);
        if (mode !== u.startState.field(modeField)) handlers.onMode(mode);
      }),
    ],
  });
  const at = Math.min(caret ?? state.doc.length, state.doc.length);
  return state.update({ selection: { anchor: at } }).state;
}
