# Zen Writer

A quiet Markdown editor: the line you type on grows, everything else waits. Tauri 2, React, TypeScript.

## Commands

| Command | What it does |
| --- | --- |
| `npm install` | Install dependencies |
| `npm run tauri dev` | Run the desktop app with reload |
| `npm run tauri build` | Build the app and its installer |
| `npm run dev` | Run in a browser at http://localhost:1420 |
| `npm test` | Frontend tests |
| `cargo test` (in `src-tauri`) | File handling tests |

Needs Node, Rust and the Visual Studio C++ Build Tools (with the ARM64 compiler on ARM machines).

## Files

Click the folder name in the explorer to open a folder. `.md`, `.markdown` and `.txt` files are
listed and saved as you type. Line endings, BOM and blank lines are kept.

Every 2 seconds, and when the window regains focus, the open file is compared with the disk. A file
changed by another program is reloaded if nothing here is unsaved; otherwise the app asks which
version to keep. A save never overwrites a change it has not seen.

## Editing

The editor is [CodeMirror 6](https://codemirror.net/). It holds the file's Markdown as it is; lines
you are not editing show it styled, with the markers hidden. Clicking, double-clicking, dragging,
input methods, copy and paste work as in any text field. Undo and redo (Ctrl Shift Z or Ctrl Y) are
kept per file while the app is open. Ctrl F finds and replaces.

In the More menu:

- **Typing line size** sets how much the line you type on grows, from 1× to 2.5×.
- **Typewriter scrolling** keeps that line in the middle of the window while you type or move with
  the keyboard, gliding there instead of jumping. Clicks don't scroll the page.
- **Blur other lines** blurs and fades every line but the one you type on while editing. Pointing
  at a line sharpens it a little, so you can see what you are about to click.

Both are remembered.

The editor code is in `src/lib`: `editorState.ts` sets up an editor for a file, `livePreview.ts`
styles it, `commands.ts` has the formatting commands, and `prefs.ts` the two settings.

The browser version has no folder access; it keeps sample files in local storage.
