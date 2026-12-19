import { EditorSelection } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { afterEach, describe, expect, it } from 'vitest';
import { editor } from '../test/editor';
import { backspace, enter, link, prefix, wrap } from './commands';
import { setMode } from './livePreview';
import { countWords } from './markdown';

let views: EditorView[] = [];
const make = (doc: string, a = 0, b = a) => {
  const v = editor(doc, a, b);
  views.push(v);
  return v;
};
const sel = (v: EditorView) => {
  const r = v.state.selection.main;
  return v.state.sliceDoc(r.from, r.to);
};

afterEach(() => {
  views.forEach((v) => v.destroy());
  views = [];
});

describe('inline styles', () => {
  it('wraps a selection and unwraps it again', () => {
    const v = make('one two', 4, 7);
    wrap('**')(v);
    expect(v.state.doc.toString()).toBe('one **two**');
    expect(sel(v)).toBe('two');
    wrap('**')(v);
    expect(v.state.doc.toString()).toBe('one two');
  });

  it('adds italic inside bold instead of removing the bold', () => {
    const v = make('**two**', 2, 5);
    wrap('*')(v);
    expect(v.state.doc.toString()).toBe('***two***');
  });

  it('wraps each line of a selection across lines, skipping blank ones', () => {
    const v = make('one\n\ntwo', 1, 7);
    wrap('**')(v);
    expect(v.state.doc.toString()).toBe('o**ne**\n\n**tw**o');
  });

  it('inserts a link with its text selected', () => {
    const v = make('see ', 4);
    link(v);
    expect(v.state.doc.toString()).toBe('see [text](url)');
    expect(sel(v)).toBe('text');
  });
});

describe('line prefixes', () => {
  it('numbers each selected line, skipping blank ones, and toggles off', () => {
    const v = make('a\nb\n\nc', 0, 6);
    prefix('1. ')(v);
    expect(v.state.doc.toString()).toBe('1. a\n2. b\n\n3. c');
    prefix('1. ')(v);
    expect(v.state.doc.toString()).toBe('a\nb\n\nc');
  });

  it('replaces another prefix', () => {
    const v = make('- item', 6);
    prefix('## ')(v);
    expect(v.state.doc.toString()).toBe('## item');
    expect(v.state.selection.main.head).toBe(7);
  });
});

describe('Enter and Backspace', () => {
  it('continues a list', () => {
    const v = make('- one', 5);
    enter(v);
    expect(v.state.doc.toString()).toBe('- one\n- ');
  });

  it('starts a new paragraph after a blank line, and joins it back', () => {
    const v = make('one two', 3);
    enter(v);
    expect(v.state.doc.toString()).toBe('one\n\n two');
    backspace(v);
    expect(v.state.doc.toString()).toBe('one two');
  });

  it('adds single lines inside code', () => {
    const v = make('```\ncode\n```', 8);
    enter(v);
    expect(v.state.doc.toString()).toBe('```\ncode\n\n```');
  });
});

describe('live preview', () => {
  const lines = (v: EditorView) => [...v.contentDOM.querySelectorAll('.cm-line')] as HTMLElement[];

  it('styles Markdown and hides its markers', () => {
    const v = make('# Title\n\n**bold** and [link](u)\n\n- [x] done\n- item\n\n---');
    const [h, , p, , task, item, , rule] = lines(v);
    expect(h.className).toContain('k-h1');
    expect(h.textContent).toBe('Title');
    expect(p.textContent).toBe('bold and link');
    expect(p.querySelector('.seg-bold')!.textContent).toBe('bold');
    expect(p.querySelector('.seg-link')!.textContent).toBe('link');
    expect(task.className).toContain('is-done');
    expect(task.querySelector('[aria-label=Done]')).toBeTruthy();
    expect(item.querySelector('.marker')!.textContent).toBe('–');
    expect(rule.querySelector('[role=separator]')).toBeTruthy();
  });

  it('shows the line being edited as Markdown, enlarged', () => {
    const v = make('# Title\n\n**bold**', 12);
    v.dispatch({ effects: setMode.of('edit') });
    const [h, , p] = lines(v);
    expect(p.textContent).toBe('**bold**');
    expect(p.className).toContain('is-active');
    expect(h.textContent).toBe('Title');
  });

  it('shows every selected line as Markdown, at the normal size', () => {
    const v = make('# Title\n\n**bold**', 0);
    v.dispatch({ effects: setMode.of('edit'), selection: EditorSelection.range(2, 12) });
    const [h, , p] = lines(v);
    expect(h.textContent).toBe('# Title');
    expect(p.textContent).toBe('**bold**');
    expect(p.className).toContain('is-raw');
    expect(p.className).not.toContain('is-active');
  });
});

it('counts words without Markdown', () => {
  expect(countWords('# A **bold** - [link](u)')).toBe(4);
});
