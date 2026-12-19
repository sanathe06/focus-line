import { KeyboardEvent, useEffect, useLayoutEffect, useRef } from 'react';
import * as edits from '../lib/editing';
import { Block, classify, inline, isCode, isList, Kind, LineInfo } from '../lib/markdown';
import { matchCommand } from '../lib/shortcuts';
import type { Zen } from '../useZen';

const BASE = 19;
/** How much the line being typed grows. */
const FOCUS_SCALE = 1.85;
const SIZES: Partial<Record<Kind, number>> = { h1: 34, h2: 26, h3: 21 };

function marginTop(i: number, k: Kind, prev: Kind | null) {
  if (i === 0) return 0;
  if (k === 'h1') return 44;
  if (k === 'h2') return 36;
  if (k === 'h3') return 28;
  if (isList(k) && isList(prev)) return 8;
  if (isCode(k) && isCode(prev)) return 0;
  if (k === 'quote' && prev === 'quote') return 0;
  return 18;
}

const lineOf = (target: EventTarget | null): number | null => {
  const el = target instanceof Element ? target.closest<HTMLElement>('[data-line]') : null;
  return el ? Number(el.dataset.line) : null;
};

/** Maps a point in a rendered line to [line, column] in the Markdown source. */
function position(node: Node, offset: number, blocks: Block[], infos: LineInfo[]): [number, number] | null {
  const el = node instanceof Element ? node : node.parentElement;
  const lineEl = el?.closest<HTMLElement>('[data-line]');
  if (!el || !lineEl) return null;
  const i = Number(lineEl.dataset.line);
  if (!blocks[i]) return null;
  const text = blocks[i].text;
  // the body is what follows the line's marker (#, -, >, …)
  const start = text.length - infos[i].body.length;
  const seg = el.closest<HTMLElement>('[data-from]');
  if (seg) {
    const into = node.nodeType === Node.TEXT_NODE ? offset : offset > 0 ? (seg.textContent ?? '').length : 0;
    return [i, Math.min(text.length, start + Number(seg.dataset.from) + into)];
  }
  if (el.closest('.marker, .checkbox')) return [i, start];
  return [i, offset === 0 ? start : text.length];
}

function Rendered({ info, text }: { info: LineInfo; text: string }) {
  const segs = isCode(info.kind) ? [{ text: text || ' ', from: 0, style: undefined }] : inline(info.body);
  return (
    <>
      {(info.kind === 'ul' || info.kind === 'ol') && (
        <span className="marker">{info.kind === 'ol' ? `${info.num}.` : '–'}</span>
      )}
      {info.kind === 'task' && <span role="img" aria-label={info.done ? 'Done' : 'To do'} className="checkbox" />}
      <span className="line-body">
        {segs.map((s, i) => (
          <span key={i} data-from={s.from} className={s.style ? `seg seg-${s.style}` : 'seg'}>{s.text}</span>
        ))}
      </span>
    </>
  );
}

export function Editor({ zen }: { zen: Zen }) {
  const { state, ref, textarea, caret, focusToken } = zen;
  const editing = state.mode === 'edit';
  const infos = classify(state.blocks.map((b) => b.text));
  const scroller = useRef<HTMLElement>(null);
  /** The line under the pointer when a press began on the page; undefined when not pressed. */
  const pressed = useRef<number | null | undefined>(undefined);

  useLayoutEffect(() => {
    const ta = textarea.current;
    const sc = scroller.current;
    if (!focusToken || !ta || !sc) return;
    if (document.activeElement !== ta) ta.focus({ preventScroll: true });
    const { a, b, back } = caret.current;
    ta.setSelectionRange(a, b, back ? 'backward' : 'forward');
    caret.current.pending = false;
    const r = ta.getBoundingClientRect();
    const q = sc.getBoundingClientRect();
    const d = r.top + r.height / 2 - (q.top + q.height / 2);
    if (Math.abs(d) > 60 && r.height < q.height / 2) sc.scrollBy?.({ top: d, behavior: 'smooth' });
  }, [focusToken, textarea, caret]);

  // A newly opened file starts at the top.
  useLayoutEffect(() => {
    if (ref.current.mode === 'preview' && scroller.current) scroller.current.scrollTop = 0;
  }, [state.cur, ref]);

  /** Opens the editor where the page was clicked, or on the text selected by dragging. */
  const pick = useRef((_target: EventTarget | null, _down: number | null) => {});
  pick.current = (target, down) => {
    const s = ref.current;
    const lines = classify(s.blocks.map((b) => b.text));
    const sel = window.getSelection();
    const anchor = sel?.anchorNode ? position(sel.anchorNode, sel.anchorOffset, s.blocks, lines) : null;
    const head = sel && !sel.isCollapsed && sel.focusNode ? position(sel.focusNode, sel.focusOffset, s.blocks, lines) : null;
    let p = anchor ?? head;
    let q = head ?? anchor;
    const fallback = lineOf(target) ?? down;
    if (!p || !q || (sel?.isCollapsed && fallback !== null && p[0] !== fallback)) {
      if (fallback === null || !s.blocks[fallback]) return;
      zen.go(fallback, s.blocks[fallback].text.length);
      return;
    }
    const back = q[0] < p[0] || (q[0] === p[0] && q[1] < p[1]);
    if (back) [p, q] = [q, p];
    sel?.removeAllRanges();
    zen.select(p[0], q[0], p[1], edits.offsetOf(s.blocks, p[0], q[0], q[1]), back);
  };

  useEffect(() => {
    const onUp = (e: MouseEvent) => {
      const down = pressed.current;
      if (down === undefined) return;
      pressed.current = undefined;
      if (e.button === 0) pick.current(e.target, down);
    };
    window.addEventListener('mouseup', onUp);
    return () => window.removeEventListener('mouseup', onUp);
  }, []);

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.nativeEvent.isComposing) return;
    const ta = e.currentTarget;
    const a = ta.selectionStart;
    const b = ta.selectionEnd;
    caret.current = { a, b, back: ta.selectionDirection === 'backward' };
    const s = ref.current;
    const r = zen.range();
    if (e.metaKey || e.ctrlKey) {
      const plain = !e.altKey && !e.shiftKey;
      if (plain && e.code === 'KeyA') {
        e.preventDefault();
        const n = s.blocks.length - 1;
        zen.select(0, n, 0, edits.joined(s.blocks, 0, n).length);
      } else if (!e.altKey && e.code === 'KeyZ') {
        e.preventDefault();
        if (e.shiftKey) zen.redo();
        else zen.undo();
      } else if (plain && e.code === 'KeyY') {
        e.preventDefault();
        zen.redo();
      } else {
        const command = matchCommand(e);
        if (command) {
          e.preventDefault();
          command.run(zen);
        }
      }
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      zen.apply(edits.enter(s.blocks, r));
    } else if (e.key === 'Backspace' && a === 0 && b === 0 && s.active > 0) {
      e.preventDefault();
      zen.apply(edits.join(s.blocks, s.active - 1));
    } else if (e.key === 'Delete' && a === ta.value.length && b === a && s.last < s.blocks.length - 1) {
      e.preventDefault();
      zen.apply(edits.join(s.blocks, s.last));
    } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.altKey) {
      const up = e.key === 'ArrowUp';
      const shift = e.shiftKey;
      const { active, last } = s;
      const len = ta.value.length;
      // let the caret move within the text first; at its edge, move to the next line
      setTimeout(() => {
        const now = ref.current;
        if (now.active !== active || now.last !== last || !ta.isConnected) return;
        const x = ta.selectionStart;
        const y = ta.selectionEnd;
        if (shift) {
          // grow the selection by a whole line, keeping its far end
          if (up && x === 0 && a === 0 && active > 0) {
            zen.select(active - 1, last, 0, y + now.blocks[active - 1].text.length + 1, true);
          } else if (!up && y === len && b === len && last < now.blocks.length - 1) {
            zen.select(active, last + 1, x, y + now.blocks[last + 1].text.length + 1);
          }
        } else if (up && x === 0 && y === 0 && active > 0) {
          zen.go(active - 1, now.blocks[active - 1].text.length);
        } else if (!up && x === len && y === len && last < now.blocks.length - 1) {
          zen.go(last + 1, 0);
        }
      }, 0);
    }
  }

  const multi = state.last > state.active;

  return (
    <main
      className="scroller zthin"
      ref={scroller}
      onMouseDown={(e) => {
        if (e.button !== 0 || (e.target as Element).closest('.active-line')) return;
        // a press that selects no text (a scrollbar, a gap) must not reuse an old selection
        window.getSelection()?.removeAllRanges();
        pressed.current = lineOf(e.target);
      }}
    >
      <div className="page">
        {state.blocks.map((block, i) => {
          if (editing && i > state.active && i <= state.last) return null;
          const info = infos[i];
          const kind = info.kind;
          const top = marginTop(i, kind, i ? infos[i - 1].kind : null);
          const cls = `k-${kind}${info.done ? ' is-done' : ''}`;
          if (editing && i === state.active) {
            const value = edits.joined(state.blocks, state.active, state.last);
            const size = multi ? BASE : Math.round(Math.max(BASE * FOCUS_SCALE, (SIZES[kind] ?? BASE) * 1.15));
            return (
              <div key={i} className={`active-line zgrow ${multi ? 'is-range' : cls}`} style={{ marginTop: top, fontSize: size }}>
                <div aria-hidden="true" className="mirror">{value + '\u200b'}</div>
                <textarea
                  ref={textarea}
                  aria-label={multi ? 'Selected lines' : 'Current line'}
                  rows={1}
                  placeholder="Type here. Start a line with # for a heading."
                  value={value}
                  onChange={(e) => zen.onChange(e.target.value, e.target.selectionStart)}
                  onKeyDown={onKeyDown}
                  onSelect={(e) => {
                    const ta = e.currentTarget;
                    // React reports the old textarea's selection after an edit has set a new one
                    if (document.activeElement === ta && !caret.current.pending) {
                      caret.current = { a: ta.selectionStart, b: ta.selectionEnd, back: ta.selectionDirection === 'backward' };
                    }
                  }}
                  onCopy={(e) => {
                    const r = zen.range();
                    if (r.a === r.b) return;
                    e.preventDefault();
                    e.clipboardData.setData('text/plain', edits.copyText(ref.current.blocks, r));
                  }}
                  onCut={(e) => {
                    const r = zen.range();
                    if (r.a === r.b) return;
                    e.preventDefault();
                    e.clipboardData.setData('text/plain', edits.copyText(ref.current.blocks, r));
                    zen.apply(edits.removeSelection(ref.current.blocks, r));
                  }}
                  onPaste={(e) => {
                    const text = e.clipboardData.getData('text/plain');
                    if (!/[\r\n]/.test(text)) return;
                    e.preventDefault();
                    zen.apply(edits.paste(ref.current.blocks, zen.range(), text));
                  }}
                />
              </div>
            );
          }
          if (kind === 'hr') {
            return (
              <div key={i} data-line={i} role="separator" className="zline rule" style={{ marginTop: top }}>
                <span />
              </div>
            );
          }
          return (
            <div key={i} data-line={i} className={`zline line ${cls}`} style={{ marginTop: top }}>
              <Rendered info={info} text={block.text} />
            </div>
          );
        })}
      </div>
    </main>
  );
}
