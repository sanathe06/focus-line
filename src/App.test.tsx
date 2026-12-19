import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';

const saved = () => JSON.parse(localStorage.getItem('zen-md-v3')!).docs.quiet as string;
const lineBox = () => screen.getByLabelText('Current line') as HTMLTextAreaElement;
const openLast = async () => {
  fireEvent.click(await screen.findByText(/On a Mac/));
  return lineBox();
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
    fireEvent.keyDown(lineBox(), { key: 'Escape' });
    expect(screen.queryByLabelText('Current line')).toBeNull();
    expect(screen.getByText('Changed line')).toBeTruthy();
  });

  it('formats from the keyboard and undoes', async () => {
    render(<App />);
    const box = await openLast();
    const before = box.value;
    box.setSelectionRange(0, 2);
    fireEvent.keyDown(box, { key: 'b', code: 'KeyB', ctrlKey: true });
    expect(lineBox().value).toBe(`**On**${before.slice(2)}`);
    fireEvent.keyDown(lineBox(), { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(lineBox().value).toBe(before);
    expect([lineBox().selectionStart, lineBox().selectionEnd]).toEqual([0, 2]);
  });

  it('splits on Enter and joins on Backspace', async () => {
    render(<App />);
    const box = await openLast();
    const before = box.value;
    box.setSelectionRange(4, 4);
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(lineBox().value).toBe(before.slice(4));
    lineBox().setSelectionRange(0, 0);
    fireEvent.keyDown(lineBox(), { key: 'Backspace' });
    expect(lineBox().value).toBe(before);
  });

  it('opens another file from the explorer and keeps the edit', async () => {
    render(<App />);
    const box = await openLast();
    fireEvent.change(box, { target: { value: 'Kept', selectionStart: 4 } });
    fireEvent.click(screen.getByRole('button', { name: 'Files' }));
    fireEvent.click(screen.getByRole('button', { name: 'ideas.md' }));
    await screen.findByText('Ideas');
    expect(saved()).toContain('Kept');
    expect((screen.getByLabelText('File name') as HTMLInputElement).value).toBe('ideas.md');
  });

  it('creates and renames a file, and toggles the theme and shortcuts', async () => {
    render(<App />);
    await screen.findByText(/On a Mac/);
    fireEvent.click(screen.getByRole('button', { name: 'Files' }));
    fireEvent.click(screen.getByRole('button', { name: 'New file' }));
    await waitFor(() => expect(lineBox().value).toBe(''));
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
