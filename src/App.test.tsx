import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';

const saved = () => JSON.parse(localStorage.getItem('zen-md-v3')!).docs.quiet as string;
const editor = () => document.querySelector('textarea') as HTMLTextAreaElement;

/** Presses and releases the mouse with the browser's selection set from
 *  `start` to `end`, as a click or a drag over rendered text leaves it. */
function press(start: [HTMLElement, number], end = start) {
  const range = document.createRange();
  const sel = window.getSelection()!;
  fireEvent.mouseDown(start[0]);
  range.setStart(start[0].firstChild!, start[1]);
  sel.removeAllRanges();
  sel.addRange(range);
  if (end !== start) sel.extend(end[0].firstChild!, end[1]);
  fireEvent.mouseUp(end[0]);
}

const openLast = async () => {
  const seg = await screen.findByText(/On a Mac/);
  press([seg, seg.textContent!.length]);
  return editor();
};

describe('App', () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  it('edits the clicked line, saves it and returns to preview on Esc', async () => {
    render(<App />);
    const box = await openLast();
    expect(document.activeElement).toBe(box);
    fireEvent.change(box, { target: { value: 'Changed line', selectionStart: 12 } });
    await waitFor(() => expect(saved()).toContain('Changed line'));
    expect(saved()).toContain('# A quiet page\n\nThe line you type on');
    fireEvent.keyDown(editor(), { key: 'Escape' });
    expect(document.querySelector('textarea')).toBeNull();
    expect(screen.getByText('Changed line')).toBeTruthy();
  });

  it('puts the caret where the line was clicked, past hidden Markdown', async () => {
    render(<App />);
    const seg = await screen.findByText(/with Ctrl B,/);
    press([seg, 1]);
    expect(editor().value.slice(0, editor().selectionStart)).toBe('- **Bold** ');
  });

  it('selects across lines by dragging and replaces the selection', async () => {
    render(<App />);
    const first = await screen.findByText(/^The line you type/);
    const second = screen.getByText('Style from the keyboard');
    press([first, 4], [second, 5]);
    const box = editor();
    expect(box.value).toBe(`${first.textContent}\n## Style from the keyboard`);
    expect(box.value.slice(box.selectionStart, box.selectionEnd)).toBe(`${first.textContent!.slice(4)}\n## Style`);
    fireEvent.change(box, { target: { value: 'The X from the keyboard', selectionStart: 5 } });
    await waitFor(() => expect(saved()).toContain('# A quiet page\n\nThe X from the keyboard\n\n- **Bold**'));
  });

  it('formats from the keyboard, undoes and redoes', async () => {
    render(<App />);
    const box = await openLast();
    const before = box.value;
    box.setSelectionRange(0, 2);
    fireEvent.keyDown(box, { key: 'b', code: 'KeyB', ctrlKey: true });
    expect(editor().value).toBe(`**On**${before.slice(2)}`);
    fireEvent.keyDown(editor(), { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(editor().value).toBe(before);
    expect([editor().selectionStart, editor().selectionEnd]).toEqual([0, 2]);
    fireEvent.keyDown(editor(), { key: 'Z', code: 'KeyZ', ctrlKey: true, shiftKey: true });
    expect(editor().value).toBe(`**On**${before.slice(2)}`);
  });

  it('keeps each file\'s undo history when switching files', async () => {
    render(<App />);
    const box = await openLast();
    const before = box.value;
    fireEvent.change(box, { target: { value: 'Kept', selectionStart: 4 } });
    fireEvent.click(screen.getByRole('button', { name: 'Files' }));
    fireEvent.click(screen.getByRole('button', { name: 'ideas.md' }));
    await screen.findByText('Ideas');
    expect(saved()).toContain('Kept');
    expect((screen.getByLabelText('File name') as HTMLInputElement).value).toBe('ideas.md');
    fireEvent.click(screen.getByRole('button', { name: 'Files' }));
    fireEvent.click(screen.getByRole('button', { name: 'quiet-page.md' }));
    await screen.findByText('Kept');
    fireEvent.keyDown(document.body, { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(editor().value).toBe(before);
    await waitFor(() => expect(saved()).not.toContain('Kept'));
  });

  it('splits on Enter and joins on Backspace', async () => {
    render(<App />);
    const box = await openLast();
    const before = box.value;
    box.setSelectionRange(4, 4);
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(editor().value).toBe(before.slice(4));
    editor().setSelectionRange(0, 0);
    fireEvent.keyDown(editor(), { key: 'Backspace' });
    expect(editor().value).toBe(before);
  });

  it('selects the whole document', async () => {
    render(<App />);
    const box = await openLast();
    fireEvent.keyDown(box, { key: 'a', code: 'KeyA', ctrlKey: true });
    expect(editor().value.startsWith('# A quiet page\nThe line')).toBe(true);
    expect(editor().selectionEnd - editor().selectionStart).toBe(editor().value.length);
  });

  it('creates and renames a file, and toggles the theme and shortcuts', async () => {
    render(<App />);
    await screen.findByText(/On a Mac/);
    fireEvent.click(screen.getByRole('button', { name: 'Files' }));
    fireEvent.click(screen.getByRole('button', { name: 'New file' }));
    await waitFor(() => expect(editor().value).toBe(''));
    const name = screen.getByLabelText('File name') as HTMLInputElement;
    fireEvent.change(name, { target: { value: 'fresh.md' } });
    fireEvent.blur(name);
    await waitFor(() => expect(name.value).toBe('fresh.md'));

    fireEvent.click(screen.getByRole('button', { name: 'Light theme' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    fireEvent.keyDown(window, { code: 'Slash', ctrlKey: true });
    expect(screen.getByRole('complementary', { name: 'Shortcuts' })).toBeTruthy();
  });
});
