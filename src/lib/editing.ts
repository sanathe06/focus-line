import { Block, classify, line } from './markdown';

/** The result of an edit: the new lines, the active line and its selection. */
export interface Edit {
  blocks: Block[];
  active: number;
  start: number;
  end: number;
}

const edit = (blocks: Block[], active: number, start: number, end = start): Edit => ({ blocks, active, start, end });

function setText(blocks: Block[], i: number, text: string): Block[] {
  const next = blocks.slice();
  next[i] = { ...next[i], text };
  return next;
}

/** Typed or pasted value of the active line; newlines split it into several. */
export function change(blocks: Block[], i: number, value: string, caret: number): Edit {
  const v = value.replace(/\r/g, '');
  if (v.indexOf('\n') < 0) return edit(setText(blocks, i, v), i, caret);
  const parts = v.split('\n');
  const next = blocks.slice();
  next.splice(i, 1, ...parts.map((t, n) => line(t, n === 0 ? blocks[i].gap : null)));
  const pre = value.slice(0, caret).replace(/\r/g, '');
  return edit(next, i + pre.split('\n').length - 1, pre.length - pre.lastIndexOf('\n') - 1);
}

/** Toggles an inline marker such as `**` around the selection. Returns a
 *  result with unchanged `blocks` when only the caret moves. */
export function wrap(blocks: Block[], i: number, a: number, b: number, mk: string): Edit {
  const t = blocks[i].text;
  const n = mk.length;
  if (a === b) {
    if (t.slice(a, a + n) === mk) return edit(blocks, i, a + n);
    return edit(setText(blocks, i, t.slice(0, a) + mk + mk + t.slice(a)), i, a + n);
  }
  let outer = t.slice(Math.max(0, a - n), a) === mk && t.slice(b, b + n) === mk;
  if (outer && mk === '*' && t.slice(Math.max(0, a - 2), a) === '**' && t.slice(Math.max(0, a - 3), a) !== '***') outer = false;
  if (outer) return edit(setText(blocks, i, t.slice(0, a - n) + t.slice(a, b) + t.slice(b + n)), i, a - n, b - n);
  return edit(setText(blocks, i, t.slice(0, a) + mk + t.slice(a, b) + mk + t.slice(b)), i, a + n, b + n);
}

export function link(blocks: Block[], i: number, a: number, b: number): Edit {
  const t = blocks[i].text;
  if (a === b) return edit(setText(blocks, i, t.slice(0, a) + '[text](url)' + t.slice(a)), i, a + 1, a + 5);
  return edit(setText(blocks, i, t.slice(0, a) + '[' + t.slice(a, b) + '](url)' + t.slice(b)), i, b + 3, b + 6);
}

/** Sets the line's Markdown prefix; applying the current one removes it. */
export function prefix(blocks: Block[], i: number, a: number, b: number, p: string): Edit {
  const t = blocks[i].text;
  const m = /^(#{1,6}\s+|>\s?|[-*]\s+\[[ xX]\]\s+|[-*]\s+|\d+\.\s+)/.exec(t);
  const cur = m ? m[0] : '';
  const same =
    p && cur &&
    (cur.trim() === p.trim() ||
      (/^\d+\.$/.test(cur.trim()) && /^\d+\.$/.test(p.trim())) ||
      (cur.includes('[') && p.includes('[')));
  const np = same ? '' : p;
  const d = np.length - cur.length;
  return edit(setText(blocks, i, np + t.slice(cur.length)), i, Math.max(np.length, a + d), Math.max(np.length, b + d));
}

/** Enter: splits the line and continues lists and quotes. */
export function enter(blocks: Block[], i: number, a: number, b: number): Edit {
  const t = blocks[i].text;
  const kind = classify(blocks.map((x) => x.text))[i].kind;
  const m = kind === 'code' || kind === 'fence' ? null : /^([-*]\s+\[[ xX]\]\s+|[-*]\s+|\d+\.\s+|>\s?)/.exec(t);
  if (m && !t.slice(m[0].length).trim()) return edit(setText(blocks, i, ''), i, 0);
  let np = '';
  if (m && a >= m[0].length) {
    const num = /^(\d+)\./.exec(m[0]);
    np = num ? `${Number(num[1]) + 1}. ` : m[0].includes('[') ? '- [ ] ' : m[0].startsWith('>') ? '> ' : m[0];
  }
  const next = blocks.slice();
  next.splice(i, 1, { ...blocks[i], text: t.slice(0, a) }, line(np + t.slice(b)));
  return edit(next, i + 1, np.length);
}

/** Joins line `i` with the one after it. */
export function join(blocks: Block[], i: number): Edit {
  const head = blocks[i].text;
  const next = blocks.slice();
  next.splice(i, 2, { ...blocks[i], text: head + blocks[i + 1].text });
  return edit(next, i, head.length);
}
