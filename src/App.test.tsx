import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';
import { key, place, text, type, view } from './test/editor';

const saved = () => JSON.parse(localStorage.getItem('zen-md-v3')!).docs.quiet as string;
const lineOf = (pos: number) => {
  const v = view();
  const { node } = v.domAtPos(pos);
  return (node instanceof Element ? node : node.parentElement!).closest('.cm-line') as HTMLElement;
};
const ready = () => screen.findByText(/On a Mac/);
const endOf = (s: string) => text().indexOf(s) + s.length;

describe('App', () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  it('edits where clicked, saves, and returns to preview on Esc', async () => {
    render(<App />);
    await ready();
    expect(view().dom.className).toContain('is-preview');
    place(endOf('On a Mac'));
    expect(view().dom.className).toContain('is-edit');
    expect(screen.getByRole('button', { name: 'Edit' }).getAttribute('aria-pressed')).toBe('true');
    type(', really');
    await waitFor(() => expect(saved()).toContain('On a Mac, really, use Cmd'));
    expect(saved()).toContain('# A quiet page\n\nThe line you type on');
    key('Escape');
    expect(view().dom.className).toContain('is-preview');
  });

  it('shows the edited line as Markdown, and the rest styled', async () => {
    render(<App />);
    await ready();
    const at = text().indexOf('**Bold**');
    place(at + 3);
    expect(lineOf(at).textContent).toBe('- **Bold** with Ctrl B, *italic* with Ctrl I, `code` with Ctrl E');
    expect(lineOf(at).className).toContain('is-active');
    expect(lineOf(0).textContent).toBe('A quiet page');
  });

  it('formats from the keyboard, undoes and redoes', async () => {
    render(<App />);
    await ready();
    const at = text().indexOf('On a Mac');
    place(at, at + 2);
    const before = text();
    key('b', { ctrl: true });
    expect(text()).toContain('**On** a Mac');
    key('z', { ctrl: true });
    expect(text()).toBe(before);
    key('z', { ctrl: true, shift: true });
    expect(text()).toContain('**On** a Mac');
    key('z', { ctrl: true });
    key('y', { ctrl: true });
    expect(text()).toContain('**On** a Mac');
  });

  it('keeps each file\'s undo history when switching files', async () => {
    render(<App />);
    await ready();
    const before = text();
    place(endOf('On a Mac'));
    type(' Kept');
    fireEvent.click(screen.getByRole('button', { name: 'Files' }));
    fireEvent.click(screen.getByRole('button', { name: 'ideas.md' }));
    await screen.findByText('Ideas');
    expect(saved()).toContain('Kept');
    expect((screen.getByLabelText('File name') as HTMLInputElement).value).toBe('ideas.md');
    fireEvent.click(screen.getByRole('button', { name: 'Files' }));
    fireEvent.click(screen.getByRole('button', { name: 'quiet-page.md' }));
    await screen.findByText(/Kept/);
    fireEvent.keyDown(document.body, { key: 'z', code: 'KeyZ', ctrlKey: true });
    expect(text()).toBe(before);
    await waitFor(() => expect(saved()).not.toContain('Kept'));
  });

  it('finds and replaces', async () => {
    render(<App />);
    await ready();
    place(0);
    key('f', { ctrl: true });
    const find = await screen.findByPlaceholderText('Find');
    fireEvent.change(find, { target: { value: 'Ctrl' } });
    fireEvent.keyUp(find, { key: 'l' });
    const replace = screen.getByPlaceholderText('Replace');
    fireEvent.change(replace, { target: { value: 'Control' } });
    fireEvent.keyUp(replace, { key: 'l' });
    fireEvent.click(screen.getByRole('button', { name: 'replace all' }));
    expect(text()).not.toMatch(/Ctrl/);
    expect(text()).toContain('with Control B');
    await waitFor(() => expect(saved()).toContain('with Control B'));
  });

  it('sets the typing line size and typewriter scrolling, and remembers them', async () => {
    render(<App />);
    await ready();
    const zen = document.querySelector('.zen') as HTMLElement;
    expect(zen.className).toContain('is-typewriter');
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.change(screen.getByLabelText('Typing line size'), { target: { value: '2.4' } });
    expect(zen.style.getPropertyValue('--grow')).toBe('2.4');
    expect(screen.getByText('2.40×')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Typewriter scrolling'));
    expect(zen.className).not.toContain('is-typewriter');
    expect(zen.className).toContain('is-focus');
    fireEvent.change(screen.getByLabelText('Blur other lines'), { target: { value: '4.5' } });
    expect(zen.style.getPropertyValue('--blur')).toBe('4.5');
    expect(screen.getByText('4.5 px')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Blur other lines'), { target: { value: '0' } });
    expect(zen.className).not.toContain('is-focus');
    fireEvent.click(screen.getByLabelText('Word suggestions'));
    expect(zen.dataset.font).toBe('sans');
    fireEvent.click(screen.getByRole('radio', { name: 'Legible' }));
    expect(zen.dataset.font).toBe('legible');
    expect(screen.getByRole('radio', { name: 'Legible' }).getAttribute('aria-checked')).toBe('true');
    expect(JSON.parse(localStorage.getItem('zen-prefs')!)).toEqual({ grow: 2.4, typewriter: false, blur: 0, suggest: false, font: 'legible' });
  });

  it('creates and renames a file, and toggles the theme and shortcuts', async () => {
    render(<App />);
    await ready();
    fireEvent.click(screen.getByRole('button', { name: 'Files' }));
    fireEvent.click(screen.getByRole('button', { name: 'New file' }));
    await waitFor(() => expect(text()).toBe(''));
    expect(view().dom.className).toContain('is-edit');
    const name = screen.getByLabelText('File name') as HTMLInputElement;
    fireEvent.change(name, { target: { value: 'fresh.md' } });
    fireEvent.blur(name);
    await waitFor(() => expect(name.value).toBe('fresh.md'));

    fireEvent.click(screen.getByRole('button', { name: 'Light theme' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    key('/', { ctrl: true });
    fireEvent.keyDown(window, { key: '/', code: 'Slash', ctrlKey: true });
    expect(screen.getByRole('complementary', { name: 'Shortcuts' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Find and replace/ })).toBeTruthy();
  });
});
