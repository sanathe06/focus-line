# Focus Line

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

## Installer

`npm run tauri build` makes an installer for the machine you build on, in
`src-tauri/target/release/bundle/nsis/Focus Line_<version>_<arch>-setup.exe`. To build for a
particular kind of PC, from either kind:

| Command | Installer for | Written to |
| --- | --- | --- |
| `npm run installer:x64` | Intel and AMD PCs | `src-tauri/target/x86_64-pc-windows-msvc/release/bundle/nsis/` |
| `npm run installer:arm64` | ARM PCs | `src-tauri/target/aarch64-pc-windows-msvc/release/bundle/nsis/` |

Each needs its Rust target (`rustup target add x86_64-pc-windows-msvc` or `aarch64-pc-windows-msvc`)
and the matching MSVC build tools in the Visual Studio C++ Build Tools.

### Mac (Apple Silicon)

A Mac build has to be made on a Mac. On an Apple Silicon Mac with Xcode's command line tools,
`rustup target add aarch64-apple-darwin`, then `npm run installer:mac-arm64`. The app and a disk
image are written to `src-tauri/target/aarch64-apple-darwin/release/bundle/` (`macos/` and `dmg/`).
`src-tauri/tauri.macos.conf.json` holds the Mac settings; Tauri reads it on top of
`tauri.conf.json` only when building on a Mac.

From Windows, let GitHub build it: see Releasing below.

Without Apple signing secrets the app is ad-hoc signed. It runs, but macOS blocks the first open of
a downloaded copy: open it from Finder, then allow it under System Settings > Privacy & Security >
Open Anyway. To sign and notarize, add these repository secrets (an Apple Developer Program
membership is needed):

| Secret | What it is |
| --- | --- |
| `APPLE_CERTIFICATE` | Your Developer ID Application certificate exported as `.p12`, base64 on one line (`base64 -i cert.p12`) |
| `APPLE_CERTIFICATE_PASSWORD` | The `.p12` export password |
| `APPLE_SIGNING_IDENTITY` | Its name, like `Developer ID Application: Your Name (TEAMID)` |
| `APPLE_API_ISSUER` | App Store Connect API issuer ID, for notarization |
| `APPLE_API_KEY` | The API key's ID |
| `APPLE_API_PRIVATE_KEY` | The contents of the key's `AuthKey_<id>.p8` file |

The installer installs for the current user only, so it needs no admin rights, into `%LOCALAPPDATA%\Focus Line`,
with a Start menu shortcut and an entry in Installed apps. Uninstalling keeps your settings unless
you tick the box to delete them. The first build downloads NSIS, which Tauri uses to make the installer.

The version comes from `package.json` alone: the installer, Installed apps and the bottom of the
More menu all read it from there. Change it there before building a new release.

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

- **Font** sets the page's typeface: Sans (IBM Plex Sans), Serif (IBM Plex Serif), Mono
  (IBM Plex Mono) or Legible (Atkinson Hyperlegible, made for low vision). Menus keep Plex Sans and
  code stays monospace. All four are bundled, so they work offline.
- **Typing line size** sets how much the line you type on grows, from 1× to 2.5×.
- **Typewriter scrolling** keeps that line in the middle of the window while you type or move with
  the keyboard, gliding there instead of jumping. Clicks don't scroll the page.
- **Blur other lines** blurs and fades every line but the one you type on while editing, from 0
  (off) to 6 px. Pointing at a line sharpens it a little, so you can see what you are about to click.
- **Word suggestions** lists words as you type, from the document first and then an English
  dictionary. A word that looks mistyped gets spelling fixes, also just after you finish it, so you
  can fix it without going back. Tab takes the highlighted one, the arrow keys move between them,
  and Enter and Space go on typing. Ctrl Space asks for suggestions. Code and links get none.

These settings are remembered.

The editor code is in `src/lib`: `editorState.ts` sets up an editor for a file, `livePreview.ts`
styles it, `commands.ts` has the formatting commands, `suggest.ts` the word suggestions, and
`prefs.ts` the settings.

The browser version has no folder access; it keeps sample files in local storage.

## Releasing

`.github/workflows/release.yml` builds all three installers on GitHub and publishes a release:

1. Set the new version in `package.json`.
2. Add a section for it to `CHANGELOG.md`, headed `## <version> (<date>)`, and push to `main`.
3. Tag and push: `git tag v<version>` then `git push origin v<version>`.

The workflow checks that the tag matches `package.json` and that `CHANGELOG.md` on `main` has a
section for that version, and stops if either is missing. It then builds the Windows x64 installer
(and runs the tests), the Windows ARM64 installer on an ARM runner, and the Apple Silicon `.dmg`,
and publishes a GitHub Release named `Focus Line <version>` with that changelog section as its notes
and the three files attached. Running it by hand from the Actions tab builds the installers (kept
on the run as artifacts) without releasing.

