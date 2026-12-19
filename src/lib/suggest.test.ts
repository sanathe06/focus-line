import { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { markdown } from '@codemirror/lang-markdown';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { live } from './prefs';
import { loadDictionary, setSpeller, wordSource } from './suggest';

const words = ['the', 'there', 'these', 'writ', 'write', 'writer', 'writes', 'written', 'receive', 'relieve'];
const fake = {
  words: [...words].sort(),
  correct: (w: string) => words.includes(w.toLowerCase()),
  suggest: (w: string) => ({ writeen: ['written'], recieve: ['receive', 'relieve'] })[w] ?? [],
};

/** Suggestions with the caret at the end of `doc`, or where `|` is. */
function suggest(doc: string, explicit = false) {
  const pos = doc.includes('|') ? doc.indexOf('|') : doc.length;
  const state = EditorState.create({ doc: doc.replace('|', ''), extensions: [markdown()] });
  const result = wordSource(new CompletionContext(state, pos, explicit)) as CompletionResult | null;
  return result && { from: result.from, to: result.to, labels: result.options.map((o) => o.label) };
}

describe('word suggestions', () => {
  beforeAll(() => {
    live.suggest = true;
  });
  afterEach(() => setSpeller(fake));

  it('offers dictionary words for what is typed, shortest first', () => {
    setSpeller(fake);
    expect(suggest('A wri')?.labels).toEqual(['writ', 'write', 'writer', 'writes', 'written']);
  });

  it('puts words already in the document first, keeping the capitals typed', () => {
    setSpeller(fake);
    expect(suggest('writhing and writhing. Wri')?.labels.slice(0, 2)).toEqual(['Writhing', 'Writ']);
  });

  it('waits for three letters and stays out of code', () => {
    setSpeller(fake);
    expect(suggest('A wr')).toBeNull();
    expect(suggest('`wri')).toBeNull();
  });

  it('offers fixes for a mistyped word, and for one just finished', () => {
    setSpeller(fake);
    expect(suggest('It was writeen')).toEqual({ from: 7, to: 14, labels: ['written'] });
    expect(suggest('I recieve ')).toEqual({ from: 2, to: 9, labels: ['receive', 'relieve'] });
    expect(suggest('I receive ')).toBeNull();
  });

  it('fixes a finished word without moving the caret', () => {
    setSpeller(fake);
    const doc = 'I recieve ';
    const view = new EditorView({ doc, selection: { anchor: doc.length }, extensions: [markdown()] });
    const result = wordSource(new CompletionContext(view.state, doc.length, false)) as CompletionResult;
    const apply = result.options[0].apply as (v: EditorView, c: Completion, from: number, to: number) => void;
    apply(view, result.options[0], result.from, result.to!);
    expect(view.state.doc.toString()).toBe('I receive ');
    expect(view.state.selection.main.head).toBe(10);
    view.destroy();
  });

  it('adds a space after a word taken while typing, unless one follows', () => {
    setSpeller(fake);
    const take = (doc: string, pos: number) => {
      const view = new EditorView({ doc, selection: { anchor: pos }, extensions: [markdown()] });
      const result = wordSource(new CompletionContext(view.state, pos, false)) as CompletionResult;
      const option = result.options.find((o) => o.label === 'written')!;
      (option.apply as (v: EditorView, c: Completion, from: number, to: number) => void)(view, option, result.from, result.to!);
      const out = [view.state.doc.toString(), view.state.selection.main.head] as const;
      view.destroy();
      return out;
    };
    expect(take('It was wri', 10)).toEqual(['It was written ', 15]);
    expect(take('It was wri by hand', 10)).toEqual(['It was written by hand', 15]);
    expect(take('It was wri.', 10)).toEqual(['It was written.', 14]);
  });

  it('leaves a word alone when the caret is inside it', () => {
    setSpeller(fake);
    expect(suggest('wri|tten')).toBeNull();
  });

  it('can be turned off', () => {
    setSpeller(fake);
    live.suggest = false;
    expect(suggest('A wri')).toBeNull();
    live.suggest = true;
  });

  it('loads the English dictionary', async () => {
    setSpeller(null);
    await loadDictionary();
    expect(suggest('accomodation')?.labels[0]).toBe('accommodation');
    expect(suggest('thoug')?.labels).toContain('though');
  });
});
