import { Block, classify, line, parse, serialize } from './markdown';

/** The lines `from`..`to` shown together in the editor, and a selection
 *  `a`..`b` in their text joined with newlines. */
export interface Range {
  from: number;
  to: number;
  a: number;
  b: number;
}

/** The result of an edit: the new lines, the lines to show and the selection in them. */
export interface Edit {
  blocks: Block[];
  active: number;
  last: number;
  start: number;
  end: number;
}

const at = (blocks: Block[], i: number, start: number, end = start): Edit => ({ blocks, active: i, last: i, start, end });

export const joined = (blocks: Block[], from: number, to: number) =>
  blocks.slice(from, to + 1).map((b) => b.text).join('\n');

/** Line and column of an offset into the text joined from line `from`. */
export function locate(blocks: Block[], from: number, offset: number): [number, number] {
  let i = from;
  let o = offset;
  while (i < blocks.length - 1 && o > blocks[i].text.length) {
    o -= blocks[i].text.length + 1;
    i++;
  }
  return [i, Math.min(o, blocks[i].text.length)];
}

/** Offset of a line and column in the text joined from line `from`. */
export function offsetOf(blocks: Block[], from: number, lineNo: number, col: number): number {
  let o = col;
  for (let i = from; i < lineNo; i++) o += blocks[i].text.length + 1;
  return o;
}

function setText(blocks: Block[], i: number, text: string): Block[] {
  const next = blocks.slice();
  next[i] = { ...next[i], text };
  return next;
}

/** Replaces the range's lines with `value`, which may hold newlines. Lines
 *  left as they were keep their spacing from the file. */
export function change(blocks: Block[], r: Pick<Range, 'from' | 'to'>, value: string, caret: number): Edit {
  const v = value.replace(/\r/g, '');
  const parts = v.split('\n');
  const old = blocks.slice(r.from, r.to + 1);
  let p = 0;
  while (p < parts.length && p < old.length && parts[p] === old[p].text) p++;
  let s = 0;
  while (s < parts.length - p && s < old.length - p && parts[parts.length - 1 - s] === old[old.length - 1 - s].text) s++;
  const gap = (k: number) =>
    k < p ? old[k].gap
      : k >= parts.length - s ? old[old.length - (parts.length - k)].gap
        : k === p && p < old.length - s ? old[p].gap
          : null;
  const next = blocks.slice();
  next.splice(r.from, old.length, ...parts.map((t, k) => line(t, gap(k))));
  const pre = v.slice(0, caret);
  return at(next, r.from + pre.split('\n').length - 1, pre.length - pre.lastIndexOf('\n') - 1);
}

export function replaceSelection(blocks: Block[], r: Range, text: string): Edit {
  const value = joined(blocks, r.from, r.to);
  return change(blocks, r, value.slice(0, r.a) + text + value.slice(r.b), r.a + text.length);
}

export const removeSelection = (blocks: Block[], r: Range) => replaceSelection(blocks, r, '');

function ends(blocks: Block[], r: Range) {
  const [la, ca] = locate(blocks, r.from, r.a);
  const [lb, cb] = locate(blocks, r.from, r.b);
  return { la, ca, lb, cb };
}

function wrapLine(blocks: Block[], i: number, a: number, b: number, mk: string): Edit {
  const t = blocks[i].text;
  const n = mk.length;
  if (a === b) {
    if (t.slice(a, a + n) === mk) return at(blocks, i, a + n);
    return at(setText(blocks, i, t.slice(0, a) + mk + mk + t.slice(a)), i, a + n);
  }
  let outer = t.slice(Math.max(0, a - n), a) === mk && t.slice(b, b + n) === mk;
  if (outer && mk === '*' && t.slice(Math.max(0, a - 2), a) === '**' && t.slice(Math.max(0, a - 3), a) !== '***') outer = false;
  if (outer) return at(setText(blocks, i, t.slice(0, a - n) + t.slice(a, b) + t.slice(b + n)), i, a - n, b - n);
  return at(setText(blocks, i, t.slice(0, a) + mk + t.slice(a, b) + mk + t.slice(b)), i, a + n, b + n);
}

/** Toggles an inline marker such as `**` around the selection. Across lines,
 *  each line's part is wrapped, since Markdown styles stop at a line's end. */
export function wrap(blocks: Block[], r: Range, mk: string): Edit {
  const { la, ca, lb, cb } = ends(blocks, r);
  if (la === lb) return wrapLine(blocks, la, ca, cb, mk);
  let next = blocks;
  let end = cb;
  for (let i = la; i <= lb; i++) {
    const t = next[i].text;
    const s = i === la ? ca : 0;
    const e = i === lb ? cb : t.length;
    if (!t.slice(s, e).trim()) continue;
    next = setText(next, i, t.slice(0, s) + mk + t.slice(s, e) + mk + t.slice(e));
    if (i === lb) end = cb + 2 * mk.length;
  }
  return { blocks: next, active: la, last: lb, start: ca, end: offsetOf(next, la, lb, end) };
}

export function link(blocks: Block[], r: Range): Edit {
  const { la, ca, lb, cb } = ends(blocks, r);
  if (la !== lb) return { blocks, active: r.from, last: r.to, start: r.a, end: r.b };
  const t = blocks[la].text;
  if (ca === cb) return at(setText(blocks, la, t.slice(0, ca) + '[text](url)' + t.slice(ca)), la, ca + 1, ca + 5);
  return at(setText(blocks, la, t.slice(0, ca) + '[' + t.slice(ca, cb) + '](url)' + t.slice(cb)), la, cb + 3, cb + 6);
}

const PREFIX = /^(#{1,6}\s+|>\s?|[-*]\s+\[[ xX]\]\s+|[-*]\s+|\d+\.\s+)/;

const sameKind = (cur: string, p: string) =>
  !!p && !!cur &&
  (cur.trim() === p.trim() ||
    (/^\d+\.$/.test(cur.trim()) && /^\d+\.$/.test(p.trim())) ||
    (cur.includes('[') && p.includes('[')));

/** Sets each selected line's Markdown prefix; applying the first line's
 *  current one removes it. Numbered lists count up. */
export function prefix(blocks: Block[], r: Range, p: string): Edit {
  const { la, ca, lb, cb } = ends(blocks, r);
  const remove = sameKind(PREFIX.exec(blocks[la].text)?.[0] ?? '', p);
  let next = blocks;
  let n = 0;
  for (let i = la; i <= lb; i++) {
    const t = next[i].text;
    if (la !== lb && !t.trim()) continue;
    const cur = PREFIX.exec(t)?.[0] ?? '';
    const np = remove ? (sameKind(cur, p) ? '' : cur) : /^\d+\. $/.test(p) ? `${++n}. ` : p;
    next = setText(next, i, np + t.slice(cur.length));
  }
  if (la !== lb) return { blocks: next, active: la, last: lb, start: 0, end: joined(next, la, lb).length };
  const d = next[la].text.length - blocks[la].text.length;
  const np = next[la].text.length - (blocks[la].text.length - (PREFIX.exec(blocks[la].text)?.[0].length ?? 0));
  return at(next, la, Math.max(np, ca + d), Math.max(np, cb + d));
}

function enterLine(blocks: Block[], i: number, a: number, b: number, kind: string): Edit {
  const t = blocks[i].text;
  const m = kind === 'code' || kind === 'fence' ? null : /^([-*]\s+\[[ xX]\]\s+|[-*]\s+|\d+\.\s+|>\s?)/.exec(t);
  if (m && !t.slice(m[0].length).trim()) return at(setText(blocks, i, ''), i, 0);
  let np = '';
  if (m && a >= m[0].length) {
    const num = /^(\d+)\./.exec(m[0]);
    np = num ? `${Number(num[1]) + 1}. ` : m[0].includes('[') ? '- [ ] ' : m[0].startsWith('>') ? '> ' : m[0];
  }
  const next = blocks.slice();
  next.splice(i, 1, { ...blocks[i], text: t.slice(0, a) }, line(np + t.slice(b)));
  return at(next, i + 1, np.length);
}

/** Enter: replaces the selection with a line break, continuing lists and quotes. */
export function enter(blocks: Block[], r: Range): Edit {
  const kindOf = (b: Block[], i: number) => classify(b.map((x) => x.text))[i].kind;
  const { la, ca, lb, cb } = ends(blocks, r);
  if (la === lb) return enterLine(blocks, la, ca, cb, kindOf(blocks, la));
  const d = removeSelection(blocks, r);
  return enterLine(d.blocks, d.active, d.start, d.start, kindOf(d.blocks, d.active));
}

/** Joins line `i` with the one after it. */
export function join(blocks: Block[], i: number): Edit {
  const head = blocks[i].text;
  const next = blocks.slice();
  next.splice(i, 2, { ...blocks[i], text: head + blocks[i + 1].text });
  return at(next, i, head.length);
}

/** The selection as Markdown, with the file's blank lines between paragraphs. */
export function copyText(blocks: Block[], r: Range): string {
  const { la, ca, lb, cb } = ends(blocks, r);
  if (la === lb) return blocks[la].text.slice(ca, cb);
  const pieces = blocks.slice(la, lb + 1).map((b, k) => ({
    ...b,
    text: k === 0 ? b.text.slice(ca) : k === lb - la ? b.text.slice(0, cb) : b.text,
  }));
  pieces[0] = { ...pieces[0], gap: 0 };
  return serialize(pieces).replace(/\n$/, '');
}

/** Pastes text of several lines; blank lines in it become spacing, as when a file is opened. */
export function paste(blocks: Block[], r: Range, text: string): Edit {
  const parsed = parse(text);
  const d = removeSelection(blocks, r);
  const t = d.blocks[d.active].text;
  const lines = parsed.map((p, k) => ({ text: p.text, gap: k === 0 ? d.blocks[d.active].gap : p.gap }));
  lines[0].text = t.slice(0, d.start) + lines[0].text;
  const last = lines[lines.length - 1];
  const end = last.text.length;
  last.text += t.slice(d.start);
  const next = d.blocks.slice();
  next.splice(d.active, 1, ...lines);
  return at(next, d.active + lines.length - 1, end);
}
