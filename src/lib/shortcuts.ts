import * as edits from './editing';
import type { Zen } from '../useZen';

export const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');

export function keyNames() {
  const mac = isMac();
  return { mod: mac ? '⌘' : 'Ctrl', alt: mac ? '⌥' : 'Alt', shift: mac ? '⇧' : 'Shift' };
}

export interface Command {
  label: string;
  md: string;
  /** KeyboardEvent.code, with the modifiers held alongside Ctrl/Cmd. */
  code: string;
  alt?: boolean;
  shift?: boolean;
  run(zen: Zen): void;
}

const mark = (label: string, md: string, mk: string, code: string, shift = false): Command => ({
  label, md, code, shift,
  run: (z) => z.format((b, i, a, e) => edits.wrap(b, i, a, e, mk)),
});

const pre = (label: string, md: string, p: string, code: string, mods: Partial<Command>): Command => ({
  label, md, code, ...mods,
  run: (z) => z.format((b, i, a, e) => edits.prefix(b, i, a, e, p)),
});

export const textCommands: Command[] = [
  mark('Bold', '**text**', '**', 'KeyB'),
  mark('Italic', '*text*', '*', 'KeyI'),
  mark('Code', '`text`', '`', 'KeyE'),
  mark('Strike', '~~text~~', '~~', 'KeyX', true),
  { label: 'Link', md: '[text](url)', code: 'KeyK', run: (z) => z.format(edits.link) },
];

export const lineCommands: Command[] = [
  pre('Heading 1', '#', '# ', 'Digit1', { alt: true }),
  pre('Heading 2', '##', '## ', 'Digit2', { alt: true }),
  pre('Heading 3', '###', '### ', 'Digit3', { alt: true }),
  pre('Plain text', '', '', 'Digit0', { alt: true }),
  pre('Bullet list', '-', '- ', 'Digit8', { shift: true }),
  pre('Numbered list', '1.', '1. ', 'Digit7', { shift: true }),
  pre('Task', '- [ ]', '- [ ] ', 'Digit9', { shift: true }),
  pre('Quote', '>', '> ', 'Period', { shift: true }),
];

export function keysOf(c: Command): string[] {
  const k = keyNames();
  const key = c.code === 'Period' ? '.' : c.code.replace(/^(Key|Digit)/, '');
  return [k.mod, ...(c.alt ? [k.alt] : []), ...(c.shift ? [k.shift] : []), key];
}

export function matchCommand(e: { code: string; altKey: boolean; shiftKey: boolean }): Command | undefined {
  return [...textCommands, ...lineCommands].find(
    (c) => c.code === e.code && !!c.alt === e.altKey && !!c.shift === e.shiftKey,
  );
}
