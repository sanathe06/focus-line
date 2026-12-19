import { CSSProperties, useEffect, useState } from 'react';
import { Editor } from './components/Editor';
import { Explorer } from './components/Explorer';
import { ShortcutsSheet } from './components/ShortcutsSheet';
import { TopBar } from './components/TopBar';
import { countWords } from './lib/markdown';
import { live, Prefs, savePrefs } from './lib/prefs';
import { loadDictionary } from './lib/suggest';
import { desktop, exportDesktop } from './lib/workspace';
import { useZen } from './useZen';

type Theme = 'dark' | 'light';
const THEME = 'zen-theme';

export function App() {
  const zen = useZen();
  const { state } = zen;
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem(THEME) === 'light' ? 'light' : 'dark'));
  const [side, setSide] = useState(false);
  const [menu, setMenu] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [folderNote, setFolderNote] = useState(false);
  const [prefs, setPrefs] = useState<Prefs>(() => ({ ...live }));
  const changePrefs = (next: Prefs) => {
    Object.assign(live, next);
    savePrefs(next);
    setPrefs(next);
  };

  // the dictionary is half a megabyte: load it once the page is up
  useEffect(() => {
    if (!prefs.suggest) return;
    const t = window.setTimeout(() => void loadDictionary().catch(() => {}), 300);
    return () => window.clearTimeout(t);
  }, [prefs.suggest]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(THEME, theme);
  }, [theme]);

  // Typing closes the panels that cover the page.
  useEffect(() => {
    if (state.typing) {
      setSide(false);
      setMenu(false);
    }
  }, [state.typing, state.text]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      if (e.key === 'Escape') {
        if (menu) return setMenu(false);
        if (sheet) return setSheet(false);
        if (side) return setSide(false);
        if (zen.ref.current.mode === 'edit') {
          e.preventDefault();
          zen.setMode('preview');
        }
        return;
      }
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      // the editor and the file name field have their own undo
      const field = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if (!field && (e.code === 'KeyZ' || (e.code === 'KeyY' && !e.shiftKey))) {
        e.preventDefault();
        if (e.code === 'KeyY' || e.shiftKey) zen.redo();
        else zen.undo();
        return;
      }
      const files = () => setSide((v) => !v);
      const map: Record<string, () => void> = e.shiftKey
        ? { KeyE: files }
        : {
            Backslash: files,
            Period: () => zen.setMode(zen.ref.current.mode === 'edit' ? 'preview' : 'edit'),
            Slash: () => setSheet((v) => !v),
          };
      if (map[e.code]) {
        e.preventDefault();
        map[e.code]();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menu, sheet, side, zen]);

  const markdown = state.text;
  const words = countWords(markdown);
  const name = state.nodes.find((n) => n.id === state.cur)?.name ?? 'untitled.md';
  const hidden = state.typing && !sheet;

  return (
    <div
      className={`zen${prefs.typewriter ? ' is-typewriter' : ''}${prefs.blur > 0 ? ' is-focus' : ''}`}
      data-font={prefs.font}
      style={{ '--grow': prefs.grow, '--blur': prefs.blur } as CSSProperties}
      onMouseMove={zen.wake}
    >
      <TopBar
        hidden={hidden}
        name={name}
        editing={state.mode === 'edit'}
        dark={theme === 'dark'}
        side={side}
        menu={menu}
        markdown={markdown}
        onSide={() => setSide((v) => !v)}
        onRename={zen.rename}
        onMode={zen.setMode}
        onTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        onMenu={() => setMenu((v) => !v)}
        onShortcuts={() => {
          setMenu(false);
          setSheet(true);
        }}
        onImport={async (file) => {
          setMenu(false);
          await zen.addDoc(file.name, (await file.text()).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'));
        }}
        onExport={desktop() ? () => void exportDesktop(name, markdown) : undefined}
        prefs={prefs}
        onPrefs={changePrefs}
      />
      <div className="body">
        {side && (
          <Explorer
            folder={state.folder}
            nodes={state.nodes}
            open={state.open}
            current={state.cur}
            note={folderNote}
            onOpenFolder={() => (desktop() ? void zen.openFolder() : setFolderNote(true))}
            onNew={() => {
              setSide(false);
              void zen.addDoc('untitled.md', '');
            }}
            onToggle={zen.toggleDir}
            onPick={(id) => {
              setSide(false);
              if (id !== state.cur) void zen.openDoc(id);
            }}
          />
        )}
        <div
          className="main"
          onMouseDown={() => {
            setMenu(false);
            setSide(false);
          }}
        >
          <Editor zen={zen} />
        </div>
      </div>
      <footer className={`footer chrome${hidden ? ' is-hidden' : ''}`}>
        <span>{words} words, {Math.max(1, Math.round(words / 200))} min</span>
        <span role="status">{state.notice || (state.error ? `${state.save}: ${state.error}` : state.save)}</span>
      </footer>
      {state.conflict && (
        <div role="alert" className="conflict">
          <span>
            {state.conflict.disk === null
              ? `${name} was moved or deleted outside the app.`
              : `${name} changed outside the app.`}
          </span>
          <button type="button" className="zb zrow" onClick={() => void zen.resolve(true)}>Keep my version</button>
          <button type="button" className="zb zrow" onClick={() => void zen.resolve(false)}>
            {state.conflict.disk === null ? 'Close it' : 'Use the version on disk'}
          </button>
        </div>
      )}
      {sheet && <ShortcutsSheet zen={zen} onClose={() => setSheet(false)} onFiles={() => setSide((v) => !v)} />}
    </div>
  );
}
