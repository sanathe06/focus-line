# Changelog

All notable changes to Focus Line. Versions follow [Semantic Versioning](https://semver.org/).

## 0.2.0 (2026-12-21)

### App

- Mac build for Apple Silicon (M1 and later), as a `.dmg`.
- Releases are built on GitHub: pushing a version tag publishes the Windows x64, Windows ARM64 and
  Mac installers with that version's changelog notes.

## 0.1.0 (2026-12-20)

The first release.

### Writing

- The line you type on grows, up to 2.5× (set in the More menu); everything else stays small.
- Markdown is styled as you write: headings, bold, italic, code, links, lists, task lists, quotes,
  code blocks and rules. The marks show on the line you're editing and hide elsewhere.
- Preview and edit modes (Ctrl .).
- Blur other lines while you type, from off to 6 px.
- Typewriter scrolling keeps the line you type on in the middle of the window.
- Four page fonts: Sans (IBM Plex Sans), Serif (IBM Plex Serif), Mono (IBM Plex Mono) and Legible
  (Atkinson Hyperlegible). All are bundled and work offline.
- Light and dark themes.

### Editing

- Built on CodeMirror 6: click to place the caret, select across lines, double-click a word.
- Formatting from the keyboard: bold, italic, code, links, headings, lists, quotes and tasks.
  Press Ctrl / for every shortcut.
- Undo and redo, with separate history for each open file.
- Find and replace (Ctrl F).
- Word suggestions as you type, from your document and an English dictionary, with spelling fixes
  for words that look mistyped. Tab takes a suggestion; Enter and Space never do.

### Files

- Open a folder and work with its `.md`, `.markdown` and `.txt` files in the file explorer.
- Create and rename files.
- Saves as you type. Line endings (CRLF or LF) and a byte order mark are kept as they were.
- Notices when a file changes on disk: it reloads if you have no unsaved edits, and otherwise asks
  whether to keep your version or take the one on disk.
- Import, export and copy Markdown.

### App

- Windows installers for x64 (Intel and AMD) and ARM64 PCs: they install for the current user
  without admin rights, with a Start menu shortcut and an uninstaller.
- The version shows at the bottom of the More menu.
