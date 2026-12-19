import { deleteMarkupBackward, insertNewlineContinueMarkup } from '@codemirror/lang-markdown';
import { syntaxTree } from '@codemirror/language';
import { ChangeSpec, EditorSelection } from '@codemirror/state';
import { Command } from '@codemirror/view';

/** Toggles an inline marker such as `**` around each selection. Across lines,
 *  each line's part is wrapped, since Markdown styles stop at a line's end. */
export const wrap = (mk: string): Command => (view) => {
  const { state } = view;
  const doc = state.doc;
  const n = mk.length;
  const at = (from: number, to: number) => doc.sliceString(Math.max(0, from), Math.max(0, to));
  view.dispatch(
    state.changeByRange((range) => {
      const { from: a, to: b } = range;
      if (a === b) {
        if (at(a, a + n) === mk) return { range: EditorSelection.cursor(a + n) };
        return { changes: { from: a, insert: mk + mk }, range: EditorSelection.cursor(a + n) };
      }
      const la = doc.lineAt(a);
      const lb = doc.lineAt(b);
      if (la.number === lb.number) {
        let outer = at(a - n, a) === mk && at(b, b + n) === mk;
        // italic inside bold adds a marker instead of eating the bold one
        if (outer && mk === '*' && at(a - 2, a) === '**' && at(a - 3, a) !== '***') outer = false;
        if (outer) {
          return { changes: [{ from: a - n, to: a }, { from: b, to: b + n }], range: EditorSelection.range(a - n, b - n) };
        }
        return { changes: [{ from: a, insert: mk }, { from: b, insert: mk }], range: EditorSelection.range(a + n, b + n) };
      }
      const changes: ChangeSpec[] = [];
      for (let i = la.number; i <= lb.number; i++) {
        const line = doc.line(i);
        const s = i === la.number ? a : line.from;
        const e = i === lb.number ? b : line.to;
        if (!doc.sliceString(s, e).trim()) continue;
        changes.push({ from: s, insert: mk }, { from: e, insert: mk });
      }
      return { changes, range: EditorSelection.range(a, b + changes.length * n) };
    }),
    { userEvent: 'input.format', scrollIntoView: true },
  );
  return true;
};

export const link: Command = (view) => {
  const { state } = view;
  const { from, to } = state.selection.main;
  if (state.doc.lineAt(from).number !== state.doc.lineAt(to).number) return false;
  if (from === to) {
    view.dispatch({ changes: { from, insert: '[text](url)' }, selection: EditorSelection.range(from + 1, from + 5), userEvent: 'input.format' });
  } else {
    view.dispatch({
      changes: [{ from, insert: '[' }, { from: to, insert: '](url)' }],
      selection: EditorSelection.range(to + 3, to + 6),
      userEvent: 'input.format',
    });
  }
  return true;
};

const PREFIX = /^(#{1,6}\s+|>\s?|[-*]\s+\[[ xX]\]\s+|[-*]\s+|\d+\.\s+)/;

const sameKind = (cur: string, p: string) =>
  !!p && !!cur &&
  (cur.trim() === p.trim() ||
    (/^\d+\.$/.test(cur.trim()) && /^\d+\.$/.test(p.trim())) ||
    (cur.includes('[') && p.includes('[')));

/** Sets the Markdown prefix of each selected line; applying the first line's
 *  current one removes it. Numbered lists count up. */
export const prefix = (p: string): Command => (view) => {
  const { state } = view;
  const doc = state.doc;
  const numbers = new Set<number>();
  for (const r of state.selection.ranges) {
    for (let i = doc.lineAt(r.from).number; i <= doc.lineAt(r.to).number; i++) numbers.add(i);
  }
  const lines = [...numbers].sort((x, y) => x - y).map((i) => doc.line(i));
  const several = lines.length > 1;
  const remove = sameKind(PREFIX.exec(lines[0].text)?.[0] ?? '', p);
  const changes: ChangeSpec[] = [];
  let count = 0;
  for (const line of lines) {
    if (several && !line.text.trim()) continue;
    const cur = PREFIX.exec(line.text)?.[0] ?? '';
    const np = remove ? (sameKind(cur, p) ? '' : cur) : /^\d+\. $/.test(p) ? `${++count}. ` : p;
    if (np !== cur) changes.push({ from: line.from, to: line.from + cur.length, insert: np });
  }
  const set = state.changes(changes);
  // a caret in or before the old prefix moves past the new one
  view.dispatch({ changes: set, selection: state.selection.map(set, 1), userEvent: 'input.format', scrollIntoView: true });
  return true;
};

const inCode = (view: Parameters<Command>[0], pos: number) => {
  for (let n: ReturnType<ReturnType<typeof syntaxTree>['resolveInner']> | null = syntaxTree(view.state).resolveInner(pos, -1); n; n = n.parent) {
    if (n.name === 'FencedCode' || n.name === 'CodeBlock') return true;
  }
  return false;
};

/** Enter continues lists and quotes; elsewhere it starts a new paragraph,
 *  with the blank line Markdown needs between paragraphs. */
export const enter: Command = (view) => {
  if (insertNewlineContinueMarkup(view)) return true;
  const { state } = view;
  view.dispatch(
    state.changeByRange((range) => {
      const line = state.doc.lineAt(range.from);
      const insert = !line.text.trim() || inCode(view, range.from) ? '\n' : '\n\n';
      return { changes: { from: range.from, to: range.to, insert }, range: EditorSelection.cursor(range.from + insert.length) };
    }),
    { userEvent: 'input', scrollIntoView: true },
  );
  return true;
};

/** Backspace at the start of a paragraph joins it to the one before, over the blank lines between. */
export const backspace: Command = (view) => {
  if (deleteMarkupBackward(view)) return true;
  const { state } = view;
  const range = state.selection.main;
  if (state.selection.ranges.length > 1 || !range.empty) return false;
  const line = state.doc.lineAt(range.from);
  if (range.from !== line.from || line.number < 3 || !line.text.trim() || inCode(view, range.from)) return false;
  let prev = state.doc.line(line.number - 1);
  if (prev.text.trim()) return false;
  while (prev.number > 1 && !prev.text.trim()) prev = state.doc.line(prev.number - 1);
  if (!prev.text.trim()) return false;
  view.dispatch({ changes: { from: prev.to, to: line.from }, selection: EditorSelection.cursor(prev.to), userEvent: 'delete.backward', scrollIntoView: true });
  return true;
};
