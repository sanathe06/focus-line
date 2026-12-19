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

Click to put the caret there, or drag across lines to select them; the selected lines open together
for editing. Copy, cut and paste keep Markdown and blank lines. Undo and redo (Ctrl Shift Z or Ctrl Y)
are kept per file while the app is open.

The browser version has no folder access; it keeps sample files in local storage.
