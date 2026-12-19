import { acceptCompletion, startCompletion } from '@codemirror/autocomplete';
import { insertNewline, redo, selectAll, undo } from '@codemirror/commands';
import { openSearchPanel } from '@codemirror/search';
import { Command, KeyBinding } from '@codemirror/view';
import { backspace, enter, link, prefix, wrap } from './commands';

export const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');

export function keyNames() {
  const mac = isMac();
  return { mod: mac ? '⌘' : 'Ctrl', alt: mac ? '⌥' : 'Alt', shift: mac ? '⇧' : 'Shift' };
}

export interface Shortcut {
  label: string;
  md?: string;
  /** In CodeMirror's notation, such as Mod-Shift-x. */
  key: string;
  run: Command;
}

export const textCommands: Shortcut[] = [
  { label: 'Bold', md: '**text**', key: 'Mod-b', run: wrap('**') },
  { label: 'Italic', md: '*text*', key: 'Mod-i', run: wrap('*') },
  { label: 'Code', md: '`text`', key: 'Mod-e', run: wrap('`') },
  { label: 'Strike', md: '~~text~~', key: 'Mod-Shift-x', run: wrap('~~') },
  { label: 'Link', md: '[text](url)', key: 'Mod-k', run: link },
];

export const lineCommands: Shortcut[] = [
  { label: 'Heading 1', md: '#', key: 'Mod-Alt-1', run: prefix('# ') },
  { label: 'Heading 2', md: '##', key: 'Mod-Alt-2', run: prefix('## ') },
  { label: 'Heading 3', md: '###', key: 'Mod-Alt-3', run: prefix('### ') },
  { label: 'Plain text', md: '', key: 'Mod-Alt-0', run: prefix('') },
  { label: 'Bullet list', md: '-', key: 'Mod-Shift-8', run: prefix('- ') },
  { label: 'Numbered list', md: '1.', key: 'Mod-Shift-7', run: prefix('1. ') },
  { label: 'Task', md: '- [ ]', key: 'Mod-Shift-9', run: prefix('- [ ] ') },
  { label: 'Quote', md: '>', key: 'Mod-Shift-.', run: prefix('> ') },
];

export const editCommands: Shortcut[] = [
  { label: 'Find and replace', key: 'Mod-f', run: openSearchPanel },
  { label: 'Suggest words or a fix', key: 'Ctrl-Space', run: startCompletion },
  { label: 'Take the suggestion', key: 'Tab', run: acceptCompletion },
  { label: 'Select all', key: 'Mod-a', run: selectAll },
  { label: 'Undo', key: 'Mod-z', run: undo },
  { label: 'Redo', key: 'Mod-Shift-z', run: redo },
];

/** The editor's own keys, ahead of CodeMirror's defaults. */
export const zenKeymap: KeyBinding[] = [
  ...[...textCommands, ...lineCommands].map((c) => ({ key: c.key, run: c.run, preventDefault: true })),
  { key: 'Enter', run: enter, shift: insertNewline },
  { key: 'Backspace', run: backspace },
];

export function keysOf(key: string): string[] {
  const k = keyNames();
  const names: Record<string, string> = { Mod: k.mod, Alt: k.alt, Shift: k.shift };
  return key.split('-').map((part) => names[part] ?? part.toUpperCase());
}
