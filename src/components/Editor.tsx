import { KeyboardEvent, useLayoutEffect, useRef } from 'react';
import * as edits from '../lib/editing';
import { classify, inline, isCode, isList, Kind, LineInfo } from '../lib/markdown';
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

function Rendered({ info, text }: { info: LineInfo; text: string }) {
  const segs = isCode(info.kind) ? [{ text: text || ' ', style: undefined }] : inline(info.body);
  return (
    <>
      {(info.kind === 'ul' || info.kind === 'ol') && (
        <span className="marker">{info.kind === 'ol' ? `${info.num}.` : '–'}</span>
      )}
      {info.kind === 'task' && <span role="img" aria-label={info.done ? 'Done' : 'To do'} className="checkbox" />}
      <span className="line-body">
        {segs.map((s, i) => (
          <span key={i} className={s.style ? `seg seg-${s.style}` : 'seg'}>{s.text}</span>
        ))}
      </span>
    </>
  );
}

export function Editor({ zen }: { zen: Zen }) {
  const { state, ref, textarea, caret, caretBefore, focusToken } = zen;
  const editing = state.mode === 'edit';
  const infos = classify(state.blocks.map((b) => b.text));
  const scroller = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const ta = textarea.current;
    const sc = scroller.current;
    if (!focusToken || !ta || !sc) return;
    if (document.activeElement !== ta) ta.focus({ preventScroll: true });
    ta.setSelectionRange(caret.current[0], caret.current[1]);
    const r = ta.getBoundingClientRect();
    const q = sc.getBoundingClientRect();
    const d = r.top + r.height / 2 - (q.top + q.height / 2);
    if (Math.abs(d) > 60) sc.scrollBy?.({ top: d, behavior: 'smooth' });
  }, [focusToken, textarea, caret]);

  // A newly opened file starts at the top.
  useLayoutEffect(() => {
    if (ref.current.mode === 'preview' && scroller.current) scroller.current.scrollTop = 0;
  }, [state.cur, ref]);

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.nativeEvent.isComposing) return;
    const ta = e.currentTarget;
    const a = ta.selectionStart;
    const b = ta.selectionEnd;
    const { blocks, active: i } = ref.current;
    const text = blocks[i].text;
    caret.current = [a, b];
    caretBefore.current = [a, b];
    if (e.metaKey || e.ctrlKey) {
      if (e.code === 'KeyZ' && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        zen.undo();
        return;
      }
      const command = matchCommand(e);
      if (command) {
        e.preventDefault();
        command.run(zen);
      }
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      zen.apply(edits.enter(blocks, i, a, b));
    } else if (e.key === 'Backspace' && a === 0 && b === 0 && i > 0) {
      e.preventDefault();
      zen.apply(edits.join(blocks, i - 1));
    } else if (e.key === 'Delete' && a === text.length && b === text.length && i < blocks.length - 1) {
      e.preventDefault();
      zen.apply(edits.join(blocks, i));
    } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.shiftKey && !e.altKey) {
      const up = e.key === 'ArrowUp';
      // let the caret move within a wrapped line first
      setTimeout(() => {
        const s = ref.current;
        if (s.active !== i || !ta.isConnected) return;
        if (up && ta.selectionStart === 0 && ta.selectionEnd === 0 && i > 0) zen.go(i - 1, s.blocks[i - 1].text.length);
        else if (!up && ta.selectionStart === ta.value.length && i < s.blocks.length - 1) zen.go(i + 1, 0);
      }, 0);
    }
  }

  return (
    <main className="scroller zthin" ref={scroller}>
      <div className="page">
        {state.blocks.map((block, i) => {
          const info = infos[i];
          const kind = info.kind;
          const top = marginTop(i, kind, i ? infos[i - 1].kind : null);
          const size = SIZES[kind] ?? BASE;
          const cls = `k-${kind}${info.done ? ' is-done' : ''}`;
          if (editing && i === state.active) {
            return (
              <div
                key={i}
                className={`active-line zgrow ${cls}`}
                style={{ marginTop: top, fontSize: Math.round(Math.max(BASE * FOCUS_SCALE, size * 1.15)) }}
              >
                <div aria-hidden="true" className="mirror">{block.text + '\u200b'}</div>
                <textarea
                  ref={textarea}
                  aria-label="Current line"
                  rows={1}
                  placeholder="Type here. Start a line with # for a heading."
                  value={block.text}
                  onChange={(e) => zen.onChange(e.target.value, e.target.selectionStart)}
                  onKeyDown={onKeyDown}
                  onSelect={(e) => {
                    const ta = e.currentTarget;
                    if (document.activeElement === ta) caret.current = [ta.selectionStart, ta.selectionEnd];
                  }}
                />
              </div>
            );
          }
          if (kind === 'hr') {
            return (
              <button key={i} type="button" className="zb zline rule" aria-label="Divider. Edit this line" style={{ marginTop: top }} onClick={() => zen.go(i, block.text.length)}>
                <span />
              </button>
            );
          }
          return (
            <button key={i} type="button" className={`zb zline line ${cls}`} style={{ marginTop: top }} onClick={() => zen.go(i, block.text.length)}>
              <Rendered info={info} text={block.text} />
            </button>
          );
        })}
      </div>
    </main>
  );
}
