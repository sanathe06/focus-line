import { useCallback, useEffect, useRef, useState } from 'react';
import * as edits from './lib/editing';
import type { Edit } from './lib/editing';
import { Block, line, parse, serialize } from './lib/markdown';
import { desktop, diskWorkspace, FileNode, localWorkspace, pickFolder, Workspace } from './lib/workspace';

const FOLDER = 'zen-folder';
const CURRENT = 'zen-current';
const SAVE_DELAY = 400;

export type SaveState = 'Saved' | 'Saving…' | 'Not saved';

export interface State {
  nodes: FileNode[];
  open: Record<string, boolean>;
  cur: string | null;
  blocks: Block[];
  active: number;
  mode: 'preview' | 'edit';
  typing: boolean;
  folder: string;
  error: string;
  save: SaveState;
}

const initial: State = {
  nodes: [], open: {}, cur: null, blocks: [line('')], active: 0,
  mode: 'preview', typing: false, folder: 'notes', error: '', save: 'Saved',
};

interface Snapshot {
  blocks: Block[];
  active: number;
  start: number;
  end: number;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Document, selection, undo history and saving. */
export function useZen() {
  const [state, setState] = useState<State>(initial);
  const ref = useRef(state);
  const update = useCallback((patch: Partial<State>) => {
    ref.current = { ...ref.current, ...patch };
    setState(ref.current);
  }, []);

  const ws = useRef<Workspace | null>(null);
  const textarea = useRef<HTMLTextAreaElement | null>(null);
  const caret = useRef<[number, number]>([0, 0]);
  /** Selection as it was before the edit being applied, for undo. */
  const caretBefore = useRef<[number, number]>([0, 0]);
  /** Bumped whenever the textarea should take focus and the stored selection. */
  const [focusToken, setFocusToken] = useState(0);
  const history = useRef<Snapshot[]>([]);
  const lastPush = useRef(0);

  // Saving: one pending write, and a chain so writes finish in order.
  const pending = useRef<{ ws: Workspace; id: string; text: string } | null>(null);
  const timer = useRef<number>(undefined);
  const chain = useRef(Promise.resolve());

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const job = pending.current;
    pending.current = null;
    if (job) {
      chain.current = chain.current.then(async () => {
        try {
          await job.ws.write(job.id, job.text);
          if (!pending.current) update({ save: 'Saved', error: '' });
        } catch (e) {
          // keep the text queued so the next edit or flush retries it
          pending.current ??= job;
          update({ save: 'Not saved', error: message(e) });
        }
      });
    }
    return chain.current;
  }, [update]);

  const creating = useRef(false);

  const scheduleSave = useCallback((blocks: Block[]) => {
    const w = ws.current;
    const id = ref.current.cur;
    if (!w) return;
    update({ save: 'Saving…' });
    if (!id) {
      // Typing in a folder with no Markdown yet: make the file on the first edit.
      if (creating.current) return;
      creating.current = true;
      void (async () => {
        try {
          const created = await w.create(null, 'untitled.md', '');
          update({ cur: created, nodes: await w.list() });
          scheduleSave(ref.current.blocks);
        } catch (e) {
          update({ save: 'Not saved', error: message(e) });
        } finally {
          creating.current = false;
        }
      })();
      return;
    }
    if (pending.current && pending.current.id !== id) void flush();
    pending.current = { ws: w, id, text: serialize(blocks) };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, SAVE_DELAY);
  }, [flush, update]);

  /** Flushes, and reports whether it is safe to leave the current file. */
  const settle = useCallback(async () => {
    await flush();
    return !pending.current;
  }, [flush]);

  const openDoc = useCallback(async (id: string, edit = false) => {
    const w = ws.current;
    if (!w || !(await settle())) return;
    try {
      const blocks = parse(await w.read(id));
      const last = blocks.length - 1;
      const end = blocks[last].text.length;
      history.current = [];
      lastPush.current = 0;
      caret.current = [end, end];
      const node = ref.current.nodes.find((n) => n.id === id);
      const open = node?.parent ? { ...ref.current.open, [node.parent]: true } : ref.current.open;
      update({ cur: id, blocks, active: last, open, typing: false, mode: edit ? 'edit' : 'preview', error: '' });
      localStorage.setItem(CURRENT, id);
      if (edit) setFocusToken((t) => t + 1);
    } catch (e) {
      update({ error: message(e) });
    }
  }, [settle, update]);

  const openWorkspace = useCallback(async (next: Workspace) => {
    if (!(await settle())) return false;
    try {
      const nodes = await next.list();
      ws.current = next;
      const stored = localStorage.getItem(CURRENT);
      const files = nodes.filter((n) => !n.dir);
      const first = files.find((n) => n.id === stored) ?? files.find((n) => n.id === 'quiet') ?? files[0];
      update({ nodes, folder: next.name, cur: null, blocks: [line('')], active: 0, mode: 'preview', open: {}, error: '' });
      if (first) await openDoc(first.id);
      return true;
    } catch (e) {
      update({ error: message(e) });
      return false;
    }
  }, [openDoc, settle, update]);

  useEffect(() => {
    const folder = desktop() ? localStorage.getItem(FOLDER) : null;
    (async () => {
      if (folder && (await openWorkspace(diskWorkspace(folder)))) return;
      await openWorkspace(localWorkspace());
    })();
  }, [openWorkspace]);

  // Save before the window goes away.
  useEffect(() => {
    const onHide = () => void flush();
    window.addEventListener('pagehide', onHide);
    let off: (() => void) | undefined;
    let gone = false;
    if (desktop()) {
      import('@tauri-apps/api/window').then(async ({ getCurrentWindow }) => {
        const unlisten = await getCurrentWindow().onCloseRequested(async (event) => {
          if (!(await settle()) && !window.confirm('The last changes could not be saved. Close anyway?')) {
            event.preventDefault();
          }
        });
        if (gone) unlisten();
        else off = unlisten;
      });
    }
    return () => {
      gone = true;
      off?.();
      window.removeEventListener('pagehide', onHide);
    };
  }, [flush, settle]);

  const apply = useCallback((result: Edit, hard = true) => {
    const s = ref.current;
    caret.current = [result.start, result.end];
    setFocusToken((t) => t + 1);
    if (result.blocks === s.blocks) return;
    const now = Date.now();
    if (hard || !lastPush.current || now - lastPush.current > 600) {
      history.current.push({ blocks: s.blocks, active: s.active, start: caretBefore.current[0], end: caretBefore.current[1] });
      if (history.current.length > 200) history.current.shift();
    }
    lastPush.current = hard ? 0 : now;
    update({ blocks: result.blocks, active: result.active, typing: true, mode: 'edit' });
    scheduleSave(result.blocks);
  }, [scheduleSave, update]);

  const selection = useCallback((): [number, number] => {
    const ta = textarea.current;
    const n = ref.current.blocks[ref.current.active].text.length;
    const sel: [number, number] =
      ta && ta.isConnected && document.activeElement === ta
        ? [ta.selectionStart, ta.selectionEnd]
        : [Math.min(caret.current[0], n), Math.min(caret.current[1], n)];
    caretBefore.current = sel;
    return sel;
  }, []);

  const go = useCallback((i: number, at: number) => {
    caret.current = [at, at];
    setFocusToken((t) => t + 1);
    update({ active: i, mode: 'edit' });
  }, [update]);

  const setMode = useCallback((mode: 'preview' | 'edit') => {
    const s = ref.current;
    if (mode === 'preview') return update({ mode, typing: false });
    const i = Math.max(0, Math.min(s.active, s.blocks.length - 1));
    go(i, s.blocks[i].text.length);
  }, [go, update]);

  const format = useCallback((fn: (blocks: Block[], i: number, a: number, b: number) => Edit) => {
    const [a, b] = selection();
    apply(fn(ref.current.blocks, ref.current.active, a, b));
  }, [apply, selection]);

  const undo = useCallback(() => {
    const h = history.current.pop();
    if (!h) return;
    caret.current = [h.start, h.end];
    lastPush.current = 0;
    setFocusToken((t) => t + 1);
    update({ blocks: h.blocks, active: Math.min(h.active, h.blocks.length - 1) });
    scheduleSave(h.blocks);
  }, [scheduleSave, update]);

  const addDoc = useCallback(async (name: string, text: string) => {
    const w = ws.current;
    if (!w || !(await settle())) return;
    try {
      const id = await w.create(ref.current.cur, name, text);
      update({ nodes: await w.list() });
      await openDoc(id, !text);
    } catch (e) {
      update({ error: message(e) });
    }
  }, [openDoc, settle, update]);

  const rename = useCallback(async (name: string) => {
    const w = ws.current;
    const id = ref.current.cur;
    const node = ref.current.nodes.find((n) => n.id === id);
    if (!w || !id || !node || !name.trim() || name === node.name) return;
    if (!(await settle())) return;
    try {
      const next = await w.rename(id, name.trim());
      const nodes = await w.list();
      // another file may have been opened while this one was being renamed
      if (ref.current.cur === id) {
        update({ nodes, cur: next, error: '' });
        localStorage.setItem(CURRENT, next);
      } else {
        update({ nodes });
      }
    } catch (e) {
      update({ error: message(e) });
    }
  }, [settle, update]);

  const openFolder = useCallback(async () => {
    const root = await pickFolder();
    if (!root) return;
    if (await openWorkspace(diskWorkspace(root))) localStorage.setItem(FOLDER, root);
  }, [openWorkspace]);

  const toggleDir = useCallback((id: string) => {
    update({ open: { ...ref.current.open, [id]: !ref.current.open[id] } });
  }, [update]);

  const wake = useCallback(() => {
    if (ref.current.typing) update({ typing: false });
  }, [update]);

  return {
    state, ref, textarea, caret, caretBefore, focusToken,
    apply, format, go, setMode, undo, openDoc, addDoc, rename, openFolder, toggleDir, wake,
    onChange(value: string, at: number) {
      const s = ref.current;
      caretBefore.current = caret.current;
      apply(edits.change(s.blocks, s.active, value, at), value.includes('\n'));
    },
  };
}

export type Zen = ReturnType<typeof useZen>;
