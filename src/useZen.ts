import { useCallback, useEffect, useRef, useState } from 'react';
import * as edits from './lib/editing';
import type { Edit, Range } from './lib/editing';
import { Block, line, parse, serialize } from './lib/markdown';
import { desktop, diskWorkspace, FileNode, localWorkspace, pickFolder, Workspace } from './lib/workspace';

const FOLDER = 'zen-folder';
const CURRENT = 'zen-current';
const SAVE_DELAY = 400;
const CHECK_EVERY = 2000;
const NOTICE_FOR = 4000;

export type SaveState = 'Saved' | 'Saving…' | 'Not saved';

/** The file changed outside the app while it had unsaved edits; `disk` is null when it is gone. */
export interface Conflict {
  disk: string | null;
}

export interface State {
  nodes: FileNode[];
  open: Record<string, boolean>;
  cur: string | null;
  blocks: Block[];
  /** First and last line in the editor; more than one while a selection spans lines. */
  active: number;
  last: number;
  mode: 'preview' | 'edit';
  typing: boolean;
  folder: string;
  error: string;
  save: SaveState;
  conflict: Conflict | null;
  notice: string;
}

const initial: State = {
  nodes: [], open: {}, cur: null, blocks: [line('')], active: 0, last: 0, mode: 'preview', typing: false,
  folder: 'notes', error: '', save: 'Saved', conflict: null, notice: '',
};

interface Snapshot {
  blocks: Block[];
  active: number;
  last: number;
  a: number;
  b: number;
}

interface History {
  undo: Snapshot[];
  redo: Snapshot[];
}

interface Job {
  ws: Workspace;
  id: string;
  text: string;
}

export interface Caret {
  a: number;
  b: number;
  back: boolean;
  /** Set until the editor has put this selection in the textarea. */
  pending?: boolean;
}

const fresh = (): History => ({ undo: [], redo: [] });
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const isConflict = (e: unknown) => /^conflict/.test(message(e));

/** Document, selection, undo history, saving and outside changes. */
export function useZen() {
  const [state, setState] = useState<State>(initial);
  const ref = useRef(state);
  const update = useCallback((patch: Partial<State>) => {
    ref.current = { ...ref.current, ...patch };
    setState(ref.current);
  }, []);

  const ws = useRef<Workspace | null>(null);
  const textarea = useRef<HTMLTextAreaElement | null>(null);
  const caret = useRef<Caret>({ a: 0, b: 0, back: false });
  /** Selection before the edit being applied, for undo. */
  const before = useRef<[number, number]>([0, 0]);
  /** Bumped whenever the textarea should take focus and the stored selection. */
  const [focusToken, setFocusToken] = useState(0);
  const focus = useCallback(() => setFocusToken((t) => t + 1), []);

  // Undo history per file, for this session.
  const histories = useRef(new Map<string, History>());
  const history = useRef<History>(fresh());
  const lastPush = useRef(0);

  // What each file held on disk when last read or written.
  const bases = useRef(new Map<string, string>());

  // Saving: one pending write, and a chain so writes finish in order.
  const pending = useRef<Job | null>(null);
  const timer = useRef<number>(undefined);
  const chain = useRef(Promise.resolve());
  const writing = useRef(0);
  const writes = useRef(0);

  const noticeTimer = useRef<number>(undefined);
  const notify = useCallback((notice: string) => {
    window.clearTimeout(noticeTimer.current);
    update({ notice });
    noticeTimer.current = window.setTimeout(() => update({ notice: '' }), NOTICE_FOR);
  }, [update]);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const job = pending.current;
    if (job && !ref.current.conflict) {
      pending.current = null;
      writing.current++;
      chain.current = chain.current.then(async () => {
        try {
          const base = await job.ws.write(job.id, job.text, bases.current.get(job.id) ?? null);
          bases.current.set(job.id, base);
          writes.current++;
          if (!pending.current) update({ save: 'Saved', error: '' });
        } catch (e) {
          // keep the text queued so the next edit or flush retries it
          pending.current ??= job;
          if (isConflict(e)) {
            const disk = await job.ws.read(job.id).catch(() => null);
            update({ conflict: { disk }, save: 'Not saved', error: '' });
          } else {
            update({ save: 'Not saved', error: message(e) });
          }
        } finally {
          writing.current--;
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
    if (!id) {
      // Typing in a folder with no Markdown yet: make the file on the first edit.
      update({ save: 'Saving…' });
      if (creating.current) return;
      creating.current = true;
      void (async () => {
        try {
          const created = await w.create(null, 'untitled.md', '');
          bases.current.set(created, '');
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
    if (ref.current.conflict) return;
    update({ save: 'Saving…' });
    timer.current = window.setTimeout(flush, SAVE_DELAY);
  }, [flush, update]);

  /** Flushes, and reports whether it is safe to leave the current file. */
  const settle = useCallback(async () => {
    await flush();
    return !pending.current;
  }, [flush]);

  const switchHistory = useCallback((from: string | null, to: string) => {
    if (from) histories.current.set(from, history.current);
    history.current = histories.current.get(to) ?? fresh();
    lastPush.current = 0;
  }, []);

  const openDoc = useCallback(async (id: string, edit = false) => {
    const w = ws.current;
    if (!w || !(await settle())) return;
    try {
      const text = await w.read(id);
      bases.current.set(id, text);
      const blocks = parse(text);
      const last = blocks.length - 1;
      const end = blocks[last].text.length;
      switchHistory(ref.current.cur, id);
      caret.current = { a: end, b: end, back: false, pending: edit };
      const node = ref.current.nodes.find((n) => n.id === id);
      const open = node?.parent ? { ...ref.current.open, [node.parent]: true } : ref.current.open;
      update({ cur: id, blocks, active: last, last, open, typing: false, mode: edit ? 'edit' : 'preview', error: '', conflict: null });
      localStorage.setItem(CURRENT, id);
      if (edit) focus();
    } catch (e) {
      update({ error: message(e) });
    }
  }, [focus, settle, switchHistory, update]);

  const openWorkspace = useCallback(async (next: Workspace) => {
    if (!(await settle())) return false;
    try {
      const nodes = await next.list();
      ws.current = next;
      bases.current.clear();
      histories.current.clear();
      history.current = fresh();
      const stored = localStorage.getItem(CURRENT);
      const files = nodes.filter((n) => !n.dir);
      const first = files.find((n) => n.id === stored) ?? files.find((n) => n.id === 'quiet') ?? files[0];
      update({ nodes, folder: next.name, cur: null, blocks: [line('')], active: 0, last: 0, mode: 'preview', open: {}, error: '', conflict: null });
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

  /** Shows text read from disk in place of the current file's lines. */
  const reload = useCallback((text: string, notice: string) => {
    const s = ref.current;
    if (!s.cur) return;
    window.clearTimeout(timer.current);
    pending.current = null;
    bases.current.set(s.cur, text);
    const blocks = parse(text);
    const active = Math.min(s.active, blocks.length - 1);
    const n = blocks[active].text.length;
    caret.current = { a: Math.min(caret.current.a, n), b: Math.min(caret.current.a, n), back: false, pending: s.mode === 'edit' };
    history.current = fresh();
    lastPush.current = 0;
    update({ blocks, active, last: active, conflict: null, save: 'Saved', error: '' });
    if (s.mode === 'edit') focus();
    notify(notice);
  }, [focus, notify, update]);

  // Look for changes made by other programs.
  const checking = useRef(false);
  const check = useCallback(async (tree: boolean) => {
    const w = ws.current;
    if (!w || w.kind !== 'disk' || checking.current || ref.current.conflict) return;
    checking.current = true;
    try {
      if (tree) {
        const nodes = await w.list();
        if (ws.current === w && JSON.stringify(nodes) !== JSON.stringify(ref.current.nodes)) update({ nodes });
      }
      const id = ref.current.cur;
      const seen = writes.current;
      if (!id || writing.current) return;
      const disk = await w.read(id).catch(() => null);
      // a save that ran meanwhile makes this read out of date
      if (ws.current !== w || ref.current.cur !== id || writing.current || writes.current !== seen || ref.current.conflict) return;
      if (disk === bases.current.get(id)) return;
      if (pending.current || disk === null) {
        window.clearTimeout(timer.current);
        update({ conflict: { disk }, save: pending.current ? 'Not saved' : ref.current.save });
      } else {
        reload(disk, 'Reloaded: the file changed outside the app');
      }
    } catch {
      // try again on the next check
    } finally {
      checking.current = false;
    }
  }, [reload, update]);

  useEffect(() => {
    const onFocus = () => void check(true);
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible') void check(false);
    }, CHECK_EVERY);
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(t);
      window.removeEventListener('focus', onFocus);
    };
  }, [check]);

  /** Settles a conflict by saving this version, or by taking the one on disk. */
  const resolve = useCallback(async (keep: boolean) => {
    const w = ws.current;
    const s = ref.current;
    const id = s.cur;
    const c = s.conflict;
    if (!w || !id || !c) return;
    window.clearTimeout(timer.current);
    if (!keep && c.disk !== null) return reload(c.disk, 'Loaded the version on disk');
    pending.current = null;
    if (!keep) {
      bases.current.delete(id);
      histories.current.delete(id);
      try {
        const nodes = await w.list();
        update({ conflict: null, nodes, cur: null, blocks: [line('')], active: 0, last: 0, mode: 'preview', save: 'Saved' });
        const first = nodes.find((n) => !n.dir);
        if (first) await openDoc(first.id);
      } catch (e) {
        update({ error: message(e) });
      }
      return;
    }
    const text = serialize(s.blocks);
    writing.current++;
    try {
      bases.current.set(id, await w.write(id, text, null));
      writes.current++;
      update({ conflict: null, save: 'Saved', error: '', nodes: await w.list() });
      if (pending.current) void flush();
    } catch (e) {
      pending.current ??= { ws: w, id, text };
      update({ error: message(e) });
    } finally {
      writing.current--;
    }
  }, [flush, openDoc, reload, update]);

  const apply = useCallback((result: Edit, hard = true) => {
    const s = ref.current;
    caret.current = { a: result.start, b: result.end, back: false, pending: true };
    focus();
    if (result.blocks === s.blocks) {
      update({ active: result.active, last: result.last, mode: 'edit' });
      return;
    }
    const now = Date.now();
    if (hard || !lastPush.current || now - lastPush.current > 600) {
      history.current.undo.push({ blocks: s.blocks, active: s.active, last: s.last, a: before.current[0], b: before.current[1] });
      if (history.current.undo.length > 200) history.current.undo.shift();
    }
    history.current.redo = [];
    lastPush.current = hard ? 0 : now;
    update({ blocks: result.blocks, active: result.active, last: result.last, typing: true, mode: 'edit' });
    scheduleSave(result.blocks);
  }, [focus, scheduleSave, update]);

  /** The editor's lines and selection, as edits take them. */
  const range = useCallback((): Range => {
    const s = ref.current;
    const ta = textarea.current;
    const n = edits.joined(s.blocks, s.active, s.last).length;
    const sel: [number, number] =
      ta && ta.isConnected && document.activeElement === ta
        ? [ta.selectionStart, ta.selectionEnd]
        : [Math.min(caret.current.a, n), Math.min(caret.current.b, n)];
    before.current = sel;
    return { from: s.active, to: s.last, a: sel[0], b: sel[1] };
  }, []);

  /** Shows lines `from`..`to` in the editor with a selection in their joined text. */
  const select = useCallback((from: number, to: number, a: number, b: number, back = false) => {
    caret.current = { a, b, back, pending: true };
    focus();
    update({ active: from, last: to, mode: 'edit' });
  }, [focus, update]);

  const go = useCallback((i: number, at: number) => select(i, i, at, at), [select]);

  const setMode = useCallback((mode: 'preview' | 'edit') => {
    const s = ref.current;
    if (mode === 'preview') return update({ mode, typing: false });
    const i = Math.max(0, Math.min(s.active, s.blocks.length - 1));
    go(i, s.blocks[i].text.length);
  }, [go, update]);

  const format = useCallback((fn: (blocks: Block[], r: Range) => Edit) => {
    apply(fn(ref.current.blocks, range()));
  }, [apply, range]);

  const restore = useCallback((from: Snapshot[], to: Snapshot[]) => {
    const h = from.pop();
    if (!h) return;
    const s = ref.current;
    const r = range();
    to.push({ blocks: s.blocks, active: s.active, last: s.last, a: r.a, b: r.b });
    caret.current = { a: h.a, b: h.b, back: false, pending: true };
    lastPush.current = 0;
    focus();
    const active = Math.min(h.active, h.blocks.length - 1);
    update({ blocks: h.blocks, active, last: Math.max(active, Math.min(h.last, h.blocks.length - 1)), mode: 'edit' });
    scheduleSave(h.blocks);
  }, [focus, range, scheduleSave, update]);

  const undo = useCallback(() => restore(history.current.undo, history.current.redo), [restore]);
  const redo = useCallback(() => restore(history.current.redo, history.current.undo), [restore]);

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
      const base = bases.current.get(id);
      if (base !== undefined && next !== id) {
        bases.current.set(next, base);
        bases.current.delete(id);
      }
      const nodes = await w.list();
      // another file may have been opened while this one was being renamed
      if (ref.current.cur === id) {
        update({ nodes, cur: next, error: '' });
        localStorage.setItem(CURRENT, next);
      } else {
        const h = histories.current.get(id);
        if (h) {
          histories.current.set(next, h);
          histories.current.delete(id);
        }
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

  const onChange = useCallback((value: string, at: number) => {
    const s = ref.current;
    before.current = [caret.current.a, caret.current.b];
    const lines = value.split('\n').length;
    apply(edits.change(s.blocks, { from: s.active, to: s.last }, value, at), lines !== s.last - s.active + 1);
  }, [apply]);

  return {
    state, ref, textarea, caret, focusToken,
    apply, format, range, select, go, setMode, undo, redo, resolve,
    openDoc, addDoc, rename, openFolder, toggleDir, wake, onChange,
  };
}

export type Zen = ReturnType<typeof useZen>;
