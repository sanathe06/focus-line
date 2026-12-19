import { redo as redoCommand, undo as undoCommand } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { makeState } from './lib/editorState';
import { Mode, modeField, setMode as setModeEffect } from './lib/livePreview';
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
  /** The open file's text, as the editor holds it. */
  text: string;
  mode: Mode;
  typing: boolean;
  folder: string;
  error: string;
  save: SaveState;
  conflict: Conflict | null;
  notice: string;
}

const initial: State = {
  nodes: [], open: {}, cur: null, text: '', mode: 'preview', typing: false,
  folder: 'notes', error: '', save: 'Saved', conflict: null, notice: '',
};

interface Job {
  ws: Workspace;
  id: string;
  text: string;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const isConflict = (e: unknown) => /^conflict/.test(message(e));
/** Files are compared as the editor holds them, with plain line breaks. */
const plain = (text: string) => text.replace(/\r\n?/g, '\n');

/** Files, saving and outside changes around one CodeMirror editor. */
export function useZen() {
  const [state, setState] = useState<State>(initial);
  const ref = useRef(state);
  const update = useCallback((patch: Partial<State>) => {
    ref.current = { ...ref.current, ...patch };
    setState(ref.current);
  }, []);

  const ws = useRef<Workspace | null>(null);
  const view = useRef<EditorView | null>(null);
  /** Each file's editor state, with its selection and undo history, for this session. */
  const states = useRef(new Map<string, EditorState>());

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

  const scheduleSave = useCallback((text: string) => {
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
          localStorage.setItem(CURRENT, created);
          scheduleSave(ref.current.text);
        } catch (e) {
          update({ save: 'Not saved', error: message(e) });
        } finally {
          creating.current = false;
        }
      })();
      return;
    }
    if (pending.current && pending.current.id !== id) void flush();
    pending.current = { ws: w, id, text };
    window.clearTimeout(timer.current);
    if (ref.current.conflict) return;
    update({ save: 'Saving…' });
    timer.current = window.setTimeout(flush, SAVE_DELAY);
  }, [flush, update]);

  const stable = useMemo(() => ({
    onDoc: (text: string) => {
      update({ text, typing: true });
      scheduleSave(text);
    },
    onMode: (mode: Mode) => update({ mode, ...(mode === 'preview' ? { typing: false } : {}) }),
  }), [scheduleSave, update]);

  /** The editor state while no view shows it. */
  const detached = useRef<EditorState | null>(null);
  /** Puts a file's editor state in the editor, focusing it while editing. */
  const show = useCallback((next: EditorState) => {
    const v = view.current;
    const mode = next.field(modeField);
    update({ text: next.doc.toString(), mode, typing: false });
    if (!v) {
      detached.current = next;
      return;
    }
    v.setState(next);
    if (mode === 'edit') v.focus();
  }, [update]);

  /** The open file's current editor state. */
  const current = () => view.current?.state ?? detached.current;

  /** Flushes, and reports whether it is safe to leave the current file. */
  const settle = useCallback(async () => {
    await flush();
    return !pending.current;
  }, [flush]);

  const stash = useCallback(() => {
    const id = ref.current.cur;
    const s = current();
    if (id && s) states.current.set(id, s);
  }, []);

  const openDoc = useCallback(async (id: string, edit = false) => {
    const w = ws.current;
    if (!w || !(await settle())) return;
    try {
      const text = await w.read(id);
      bases.current.set(id, text);
      stash();
      const kept = states.current.get(id);
      let next = kept && kept.doc.toString() === plain(text) ? kept : makeState(plain(text), stable);
      next = next.update({ effects: setModeEffect.of(edit ? 'edit' : 'preview') }).state;
      const node = ref.current.nodes.find((n) => n.id === id);
      const open = node?.parent ? { ...ref.current.open, [node.parent]: true } : ref.current.open;
      update({ cur: id, open, error: '', conflict: null });
      show(next);
      localStorage.setItem(CURRENT, id);
    } catch (e) {
      update({ error: message(e) });
    }
  }, [settle, show, stable, stash, update]);

  const openWorkspace = useCallback(async (next: Workspace) => {
    if (!(await settle())) return false;
    try {
      const nodes = await next.list();
      ws.current = next;
      bases.current.clear();
      states.current.clear();
      const stored = localStorage.getItem(CURRENT);
      const files = nodes.filter((n) => !n.dir);
      const first = files.find((n) => n.id === stored) ?? files.find((n) => n.id === 'quiet') ?? files[0];
      update({ nodes, folder: next.name, cur: null, open: {}, error: '', conflict: null });
      show(makeState('', stable));
      if (first) await openDoc(first.id);
      return true;
    } catch (e) {
      update({ error: message(e) });
      return false;
    }
  }, [openDoc, settle, show, stable, update]);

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

  /** Shows text read from disk in place of the open file's, keeping the caret and mode. */
  const reload = useCallback((text: string, notice: string) => {
    const s = ref.current;
    const old = current();
    if (!s.cur || !old) return;
    window.clearTimeout(timer.current);
    pending.current = null;
    bases.current.set(s.cur, text);
    let next = makeState(plain(text), stable, Math.min(old.selection.main.head, plain(text).length));
    next = next.update({ effects: setModeEffect.of(old.field(modeField)) }).state;
    update({ conflict: null, save: 'Saved', error: '' });
    show(next);
    notify(notice);
  }, [notify, show, stable, update]);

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
      states.current.delete(id);
      try {
        const nodes = await w.list();
        update({ conflict: null, nodes, cur: null, save: 'Saved' });
        show(makeState('', stable));
        const first = nodes.find((n) => !n.dir);
        if (first) await openDoc(first.id);
      } catch (e) {
        update({ error: message(e) });
      }
      return;
    }
    const text = s.text;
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
  }, [flush, openDoc, reload, show, stable, update]);

  const setMode = useCallback((mode: Mode) => {
    const v = view.current;
    if (!v) return update({ mode });
    v.dispatch({ effects: setModeEffect.of(mode), scrollIntoView: mode === 'edit' });
    if (mode === 'edit') v.focus();
  }, [update]);

  /** Runs an editor command, such as bold or undo, from outside the editor. */
  const run = useCallback((command: (v: EditorView) => boolean) => {
    const v = view.current;
    if (!v) return;
    command(v);
    v.focus();
  }, []);

  const undo = useCallback(() => run(undoCommand), [run]);
  const redo = useCallback(() => run(redoCommand), [run]);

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
        const kept = states.current.get(id);
        if (kept) {
          states.current.set(next, kept);
          states.current.delete(id);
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

  /** Called by the editor component once its view exists, or with null when it goes. */
  const attach = useCallback((v: EditorView | null) => {
    if (!v) detached.current = view.current?.state ?? detached.current;
    view.current = v;
    if (v) v.setState(detached.current ?? makeState(ref.current.text, stable));
  }, [stable]);

  return {
    state, ref, view,
    attach, run, setMode, undo, redo, resolve,
    openDoc, addDoc, rename, openFolder, toggleDir, wake,
  };
}

export type Zen = ReturnType<typeof useZen>;
