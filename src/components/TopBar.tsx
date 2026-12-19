import { useState } from 'react';
import { BLUR_MAX, FONTS, GROW_MAX, GROW_MIN, Prefs } from '../lib/prefs';
import { keyNames } from '../lib/shortcuts';
import { EyeIcon, MoonIcon, MoreIcon, PencilIcon, SidebarIcon, SunIcon } from './icons';

interface Props {
  hidden: boolean;
  name: string;
  editing: boolean;
  dark: boolean;
  side: boolean;
  menu: boolean;
  markdown: string;
  onSide(): void;
  onRename(name: string): void;
  onMode(mode: 'preview' | 'edit'): void;
  onTheme(): void;
  onMenu(): void;
  onShortcuts(): void;
  onImport(file: File): void;
  /** Desktop only; in the browser Export is a download link. */
  onExport?: () => void;
  prefs: Prefs;
  onPrefs(p: Prefs): void;
}

export function TopBar(p: Props) {
  const k = keyNames();
  const [draft, setDraft] = useState(p.name);
  const [copied, setCopied] = useState(false);
  // reset the field in the same render that switches files
  const [shown, setShown] = useState(p.name);
  if (shown !== p.name) {
    setShown(p.name);
    setDraft(p.name);
  }

  const theme = p.dark ? 'Light theme' : 'Dark theme';
  const exportName = /\.(md|markdown|txt)$/i.test(p.name) ? p.name : `${p.name}.md`;

  const commit = () => {
    p.onRename(draft);
    // a refused rename leaves the name unchanged
    setDraft(p.name);
  };

  return (
    <header className={`topbar chrome${p.hidden ? ' is-hidden' : ''}`}>
      <div className="topbar-left">
        <button type="button" className="zb zi icon" aria-label="Files" title={`Files (${k.mod} ${k.shift} E)`} aria-expanded={p.side} onClick={p.onSide}>
          <SidebarIcon />
        </button>
      </div>
      <input
        className="filename"
        aria-label="File name"
        value={draft}
        spellCheck={false}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') setDraft(p.name);
        }}
      />
      <div className="topbar-right">
        <div role="group" aria-label="Mode" className="modes">
          <button type="button" className="zb mode" aria-label="Preview" title="Preview (Esc)" aria-pressed={!p.editing} onClick={() => p.onMode('preview')}>
            <EyeIcon />
          </button>
          <button type="button" className="zb mode" aria-label="Edit" title={`Edit (${k.mod} .)`} aria-pressed={p.editing} onClick={() => p.onMode('edit')}>
            <PencilIcon />
          </button>
        </div>
        <button type="button" className="zb zi icon" aria-label={theme} title={theme} onClick={p.onTheme}>
          {p.dark ? <SunIcon /> : <MoonIcon />}
        </button>
        <button type="button" className="zb zi icon" aria-label="More" title="More" aria-haspopup="menu" aria-expanded={p.menu} onClick={p.onMenu}>
          <MoreIcon />
        </button>
        {p.menu && (
          <div role="menu" aria-label="More" className="popover menu">
            <div className="setting">
              <span id="zen-font">Font</span>
              <div role="radiogroup" aria-labelledby="zen-font" className="fonts">
                {FONTS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    role="radio"
                    aria-checked={p.prefs.font === f.id}
                    aria-label={f.label}
                    title={f.label}
                    className="zb font-choice"
                    onClick={() => p.onPrefs({ ...p.prefs, font: f.id })}
                  >
                    <span className="font-sample" style={{ fontFamily: f.family }}>Aa</span>
                    <span className="font-name">{f.label}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="setting">
              <span className="setting-head">
                <label htmlFor="zen-grow">Typing line size</label>
                <span className="mono dim">{p.prefs.grow.toFixed(2)}×</span>
              </span>
              <input
                id="zen-grow"
                type="range"
                min={GROW_MIN}
                max={GROW_MAX}
                step={0.05}
                value={p.prefs.grow}
                onChange={(e) => p.onPrefs({ ...p.prefs, grow: Number(e.target.value) })}
              />
            </div>
            <label className="zb zrow item spread check">
              <span>Typewriter scrolling</span>
              <input
                type="checkbox"
                checked={p.prefs.typewriter}
                onChange={(e) => p.onPrefs({ ...p.prefs, typewriter: e.target.checked })}
              />
            </label>
            <div className="setting">
              <span className="setting-head">
                <label htmlFor="zen-blur">Blur other lines</label>
                <span className="mono dim">{p.prefs.blur ? `${p.prefs.blur.toFixed(1)} px` : 'Off'}</span>
              </span>
              <input
                id="zen-blur"
                type="range"
                min={0}
                max={BLUR_MAX}
                step={0.5}
                value={p.prefs.blur}
                onChange={(e) => p.onPrefs({ ...p.prefs, blur: Number(e.target.value) })}
              />
            </div>
            <label className="zb zrow item spread check">
              <span>Word suggestions</span>
              <input
                type="checkbox"
                checked={p.prefs.suggest}
                onChange={(e) => p.onPrefs({ ...p.prefs, suggest: e.target.checked })}
              />
            </label>
            <div className="menu-sep" role="separator" />
            <button type="button" role="menuitem" className="zb zrow item spread" onClick={p.onShortcuts}>
              <span>Shortcuts</span>
              <span className="mono dim">{k.mod} /</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="zb zrow item"
              onClick={() => {
                navigator.clipboard.writeText(p.markdown).then(
                  () => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  },
                  () => {},
                );
              }}
            >
              {copied ? 'Copied' : 'Copy Markdown'}
            </button>
            <label className="zb zrow item file-item">
              Import a file
              <input
                type="file"
                accept=".md,.markdown,.txt"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) p.onImport(file);
                  e.target.value = '';
                }}
              />
            </label>
            {p.onExport ? (
              <button type="button" role="menuitem" className="zb zrow item" onClick={p.onExport}>Export .md</button>
            ) : (
              <a role="menuitem" className="zb zrow item" href={`data:text/markdown;charset=utf-8,${encodeURIComponent(p.markdown)}`} download={exportName}>
                Export .md
              </a>
            )}
            <div className="menu-sep" role="separator" />
            <p className="version">Focus Line {__APP_VERSION__}</p>
          </div>
        )}
      </div>
    </header>
  );
}
