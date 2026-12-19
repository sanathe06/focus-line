import { editCommands, keyNames, keysOf, lineCommands, Shortcut, textCommands } from '../lib/shortcuts';
import type { Zen } from '../useZen';
import { CloseIcon } from './icons';

interface Row {
  label: string;
  md?: string;
  keys: string[];
  run(): void;
}

export function ShortcutsSheet({ zen, onClose, onFiles }: { zen: Zen; onClose(): void; onFiles(): void }) {
  const k = keyNames();
  const fromCommands = (list: Shortcut[]): Row[] =>
    list.map((c) => ({ label: c.label, md: c.md, keys: keysOf(c.key), run: () => zen.run(c.run) }));
  const groups: [string, Row[]][] = [
    ['Text', fromCommands(textCommands)],
    ['Lines', fromCommands(lineCommands)],
    ['Editing', fromCommands(editCommands)],
    ['App', [
      { label: 'Preview or edit', keys: [k.mod, '.'], run: () => zen.setMode(zen.ref.current.mode === 'edit' ? 'preview' : 'edit') },
      { label: 'Back to preview', keys: ['Esc'], run: () => zen.setMode('preview') },
      { label: 'Files', keys: [k.mod, k.shift, 'E'], run: onFiles },
    ]],
  ];

  return (
    <aside aria-label="Shortcuts" className="popover sheet zthin">
      <div className="sheet-head">
        <h2>Shortcuts</h2>
        <button type="button" className="zb zi icon" aria-label="Close" onClick={onClose}>
          <CloseIcon />
        </button>
      </div>
      {groups.map(([title, rows]) => (
        <div key={title}>
          <h3>{title}</h3>
          {rows.map((r) => (
            <button key={r.label} type="button" className="zb zrow shortcut" onClick={r.run}>
              <span className="shortcut-name">
                <span>{r.label}</span>
                <span className="mono dim">{r.md}</span>
              </span>
              <span className="keys">
                {r.keys.map((key) => <kbd key={key}>{key}</kbd>)}
              </span>
            </button>
          ))}
        </div>
      ))}
    </aside>
  );
}
