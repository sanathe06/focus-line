import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

// A desktop app over a folder held in memory, with the Rust commands' rules.
const disk = vi.hoisted(() => new Map<string, string>());

vi.mock('@tauri-apps/api/core', () => ({
  isTauri: () => true,
  invoke: async (cmd: string, a: Record<string, string | null>) => {
    const path = a.path as string;
    switch (cmd) {
      case 'list_tree':
        return [...disk.keys()].sort().map((id) => ({ id, name: id, dir: false, depth: 0, parent: null }));
      case 'read_doc':
        if (!disk.has(path)) throw 'The system cannot find the file specified.';
        return disk.get(path);
      case 'write_doc':
        if (a.expected !== null && disk.get(path) !== a.expected) throw 'conflict: the file changed outside the app';
        disk.set(path, a.text as string);
        return a.text;
      default:
        throw new Error(`unexpected ${cmd}`);
    }
  },
}));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ onCloseRequested: async () => () => {} }),
}));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: async () => null, save: async () => null }));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function editLine(text: string, value: string) {
  const seg = await screen.findByText(text);
  fireEvent.mouseDown(seg);
  const range = document.createRange();
  range.setStart(seg.firstChild!, text.length);
  window.getSelection()!.removeAllRanges();
  window.getSelection()!.addRange(range);
  fireEvent.mouseUp(seg);
  fireEvent.change(document.querySelector('textarea')!, { target: { value, selectionStart: value.length } });
}

describe('changes made outside the app', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('zen-folder', 'C:/notes');
    disk.clear();
    disk.set('a.md', '# Title\n\nfirst\n');
  });
  afterEach(cleanup);

  it('reloads a file that changed while it had no unsaved edits', async () => {
    render(<App />);
    await screen.findByText('first');
    disk.set('a.md', '# Title\n\nchanged\n');
    disk.set('b.md', 'new file\n');
    fireEvent.focus(window);
    await screen.findByText('changed');
    expect(screen.getByRole('status').textContent).toMatch(/Reloaded/);
    fireEvent.click(screen.getByRole('button', { name: 'Files' }));
    expect(screen.getByRole('button', { name: 'b.md' })).toBeTruthy();
  });

  it('never overwrites an outside change with an unsaved edit, and can keep either', async () => {
    render(<App />);
    await editLine('first', 'mine');
    disk.set('a.md', 'theirs\n');
    fireEvent.focus(window);
    await screen.findByRole('alert');
    await sleep(600);
    expect(disk.get('a.md')).toBe('theirs\n');
    fireEvent.click(screen.getByRole('button', { name: 'Keep my version' }));
    await waitFor(() => expect(disk.get('a.md')).toBe('# Title\n\nmine\n'));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('refuses a save when the file changed after the last check', async () => {
    render(<App />);
    await editLine('first', 'mine');
    disk.set('a.md', 'theirs\n');
    await screen.findByRole('alert', {}, { timeout: 2000 });
    fireEvent.click(screen.getByRole('button', { name: 'Use the version on disk' }));
    await screen.findByText('theirs');
    await sleep(600);
    expect(disk.get('a.md')).toBe('theirs\n');
  });

  it('offers to close a file deleted outside the app', async () => {
    disk.set('b.md', 'other\n');
    render(<App />);
    await screen.findByText('first');
    disk.delete('a.md');
    fireEvent.focus(window);
    expect((await screen.findByRole('alert')).textContent).toMatch(/moved or deleted/);
    fireEvent.click(screen.getByRole('button', { name: 'Close it' }));
    await screen.findByText('other');
  });
});
