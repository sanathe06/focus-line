import { invoke, isTauri } from '@tauri-apps/api/core';
import { open, save } from '@tauri-apps/plugin-dialog';
import { sampleNodes, sampleDocs } from './sample';

export interface FileNode {
  id: string;
  name: string;
  dir: boolean;
  depth: number;
  parent: string | null;
}

export interface Workspace {
  kind: 'local' | 'disk';
  name: string;
  list(): Promise<FileNode[]>;
  read(id: string): Promise<string>;
  /** Saves unless the file no longer holds `expected` (null: save anyway).
   *  Returns what the file now holds, as `read` would return it. */
  write(id: string, text: string, expected: string | null): Promise<string>;
  /** Creates a file next to `beside` without overwriting; returns its id. */
  create(beside: string | null, name: string, text: string): Promise<string>;
  /** Returns the file's new id. */
  rename(id: string, name: string): Promise<string>;
}

const STORE = 'zen-md-v3';

interface Stored {
  nodes: FileNode[];
  docs: Record<string, string>;
}

/** The in-browser workspace, also shown by the desktop app before a folder is opened. */
export function localWorkspace(): Workspace {
  let data: Stored = { nodes: sampleNodes(), docs: sampleDocs() };
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || 'null') as Stored | null;
    if (saved && Array.isArray(saved.nodes) && saved.docs) data = saved;
  } catch {
    // unreadable storage: start from the sample
  }
  const persist = () => localStorage.setItem(STORE, JSON.stringify(data));

  return {
    kind: 'local',
    name: 'notes',
    async list() {
      return data.nodes;
    },
    async read(id) {
      return data.docs[id] ?? '';
    },
    async write(id, text) {
      data.docs[id] = text;
      persist();
      return text;
    },
    async create(beside, name, text) {
      const id = `f${Date.now()}-${data.nodes.length}`;
      const at = data.nodes.findIndex((n) => n.id === beside);
      const nodes = data.nodes.slice();
      if (at >= 0) {
        const { depth, parent } = nodes[at];
        nodes.splice(at + 1, 0, { id, name, dir: false, depth, parent });
      } else {
        nodes.push({ id, name, dir: false, depth: 0, parent: null });
      }
      data = { nodes, docs: { ...data.docs, [id]: text } };
      persist();
      return id;
    },
    async rename(id, name) {
      data.nodes = data.nodes.map((n) => (n.id === id ? { ...n, name } : n));
      persist();
      return id;
    },
  };
}

/** A real folder, read and written by the Rust commands in src-tauri. */
export function diskWorkspace(root: string): Workspace {
  return {
    kind: 'disk',
    name: root.split(/[\\/]/).filter(Boolean).pop() ?? root,
    list: () => invoke<FileNode[]>('list_tree', { root }),
    read: (id) => invoke<string>('read_doc', { root, path: id }),
    write: (id, text, expected) => invoke<string>('write_doc', { root, path: id, text, expected }),
    create: (beside, name, text) => invoke<string>('create_doc', { root, beside, name, text }),
    rename: (id, name) => invoke<string>('rename_doc', { root, path: id, name }),
  };
}

export const desktop = () => isTauri();

export async function pickFolder(): Promise<string | null> {
  return open({ directory: true, title: 'Open folder' });
}

export async function exportDesktop(name: string, text: string): Promise<void> {
  const path = await save({ defaultPath: name, filters: [{ name: 'Markdown', extensions: ['md'] }] });
  if (path) await invoke('export_doc', { path, text });
}
