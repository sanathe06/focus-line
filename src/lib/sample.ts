import type { FileNode } from './workspace';

const node = (id: string, name: string, parent: string | null = null, dir = false): FileNode => ({
  id,
  name,
  dir,
  depth: parent ? 1 : 0,
  parent,
});

export const sampleNodes = (): FileNode[] => [
  node('drafts', 'drafts', null, true),
  node('quiet', 'quiet-page.md', 'drafts'),
  node('release', 'release-notes.md', 'drafts'),
  node('journal', 'journal', null, true),
  node('j1', '2026-12-19.md', 'journal'),
  node('ideas', 'ideas.md'),
  node('readme', 'README.md'),
];

export const sampleDocs = (): Record<string, string> => ({
  quiet: `# A quiet page

The line you type on grows. Everything else stays small and waits.

## Style from the keyboard

- **Bold** with Ctrl B, *italic* with Ctrl I, \`code\` with Ctrl E
- Headings with Ctrl Alt 1, 2 and 3
- Lists, tasks and quotes with Ctrl Shift 8, 9 and .
- [x] Press Ctrl / to see every shortcut
- [ ] Click any line to edit it, press Esc to go back to preview

> You can also just type Markdown. Start a line with #, - or > and it styles itself.

On a Mac, use Cmd in place of Ctrl. The text stays plain Markdown, ready to save as a .md file.
`,
  release: `# Release notes

## 0.1

- Enlarged typing line
- Markdown styled in place
- Folder and file explorer
- [ ] Quick open with Ctrl P
`,
  j1: '# 19 December\n\nA page for today.\n',
  ideas: '# Ideas\n\n- [ ] Typewriter sound, off by default\n- [ ] Export to PDF\n- [ ] Word goal per session\n',
  readme: `# notes

This folder is the workspace. Every Markdown file in it shows in the explorer on the left.

Press Ctrl Shift E to show or hide the explorer. It stays out of the way while you write.
`,
});
