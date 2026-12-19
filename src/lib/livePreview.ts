import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { EditorState, Range, StateEffect, StateField, Text } from '@codemirror/state';
import { Decoration, DecorationSet, EditorView, ViewPlugin, ViewUpdate, WidgetType } from '@codemirror/view';

/** Preview shows every line styled; edit shows the selected lines as raw Markdown. */
export type Mode = 'preview' | 'edit';

export const setMode = StateEffect.define<Mode>();

export const modeField = StateField.define<Mode>({
  create: () => 'preview',
  update(value, tr) {
    for (const e of tr.effects) if (e.is(setMode)) value = e.value;
    return value;
  },
});

/** Clicking, selecting or typing while previewing starts editing. */
export const editOnInput = EditorState.transactionExtender.of((tr) =>
  tr.startState.field(modeField) === 'preview' &&
  (tr.docChanged || tr.isUserEvent('select')) &&
  !tr.effects.some((e) => e.is(setMode))
    ? { effects: setMode.of('edit') }
    : null,
);

export const modeClass = EditorView.editorAttributes.compute([modeField], (s) => ({ class: `is-${s.field(modeField)}` }));

class Marker extends WidgetType {
  constructor(readonly text: string) {
    super();
  }
  eq(other: Marker) {
    return other.text === this.text;
  }
  toDOM() {
    const el = document.createElement('span');
    el.className = 'marker';
    el.textContent = this.text;
    return el;
  }
  ignoreEvent() {
    return false;
  }
}

class Checkbox extends WidgetType {
  constructor(readonly done: boolean) {
    super();
  }
  eq(other: Checkbox) {
    return other.done === this.done;
  }
  toDOM() {
    const el = document.createElement('span');
    el.className = 'checkbox';
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', this.done ? 'Done' : 'To do');
    return el;
  }
  ignoreEvent() {
    return false;
  }
}

class Rule extends WidgetType {
  eq() {
    return true;
  }
  toDOM() {
    const el = document.createElement('span');
    el.className = 'rule';
    el.setAttribute('role', 'separator');
    return el;
  }
  ignoreEvent() {
    return false;
  }
}

/** Lines shown as raw Markdown: those the selection touches while editing.
 *  `single` when that is one line, which then grows. */
interface Active {
  lines: Set<number>;
  single: boolean;
}

export function activeLines(state: EditorState): Active {
  const lines = new Set<number>();
  if (state.field(modeField) === 'edit') {
    for (const r of state.selection.ranges) {
      const last = state.doc.lineAt(r.to).number;
      for (let i = state.doc.lineAt(r.from).number; i <= last; i++) lines.add(i);
    }
  }
  return { lines, single: lines.size === 1 };
}

const STYLES: Record<string, string> = {
  StrongEmphasis: 'seg-bold',
  Emphasis: 'seg-italic',
  Strikethrough: 'seg-strike',
  InlineCode: 'seg-code',
  Link: 'seg-link',
};
const HIDDEN_MARKS = new Set(['EmphasisMark', 'StrikethroughMark', 'LinkMark', 'URL', 'LinkTitle']);
/** Line classes that still apply while a line shows raw Markdown. */
const RAW_KEEPS = /^k-(h\d|code|fence|blank)$/;

/** Includes the space after a marker, so `# Title` shows as `Title`. */
const withSpace = (doc: Text, to: number) => (doc.sliceString(to, to + 1) === ' ' ? to + 1 : to);

function build(view: EditorView, active: Active): DecorationSet {
  const { state } = view;
  const doc = state.doc;
  const tree = ensureSyntaxTree(state, view.viewport.to, 50) ?? syntaxTree(state);
  const out: Range<Decoration>[] = [];
  const classes = new Map<number, Set<string>>();
  const addLine = (pos: number, cls: string) => {
    const from = doc.lineAt(pos).from;
    if (!classes.has(from)) classes.set(from, new Set());
    classes.get(from)!.add(cls);
  };
  const eachLine = (from: number, to: number, cls: (n: number, first: boolean, last: boolean) => string) => {
    const a = doc.lineAt(from).number;
    const b = doc.lineAt(to).number;
    for (let n = a; n <= b; n++) addLine(doc.line(n).from, cls(n, n === a, n === b));
  };
  const raw = (pos: number) => active.lines.has(doc.lineAt(pos).number);
  const hide = (from: number, to: number) => {
    if (to > from) out.push(Decoration.replace({}).range(from, to));
  };

  for (const { from, to } of view.visibleRanges) {
    for (let pos = from; pos <= to;) {
      const line = doc.lineAt(pos);
      if (!line.text.trim()) addLine(line.from, 'k-blank');
      if (active.lines.has(line.number)) addLine(line.from, '');
      pos = line.to + 1;
    }
    tree.iterate({
      from,
      to,
      enter: (node) => {
        const name = node.name;
        const heading = /^ATXHeading(\d)$/.exec(name);
        if (heading) {
          addLine(node.from, `k-h${Math.min(3, Number(heading[1]))}`);
        } else if (name === 'HeaderMark') {
          if (!raw(node.from)) hide(node.from, withSpace(doc, node.to));
        } else if (STYLES[name]) {
          if (!raw(node.from)) out.push(Decoration.mark({ class: STYLES[name] }).range(node.from, node.to));
        } else if (HIDDEN_MARKS.has(name) || (name === 'CodeMark' && node.node.parent?.name === 'InlineCode')) {
          if (!raw(node.from)) hide(node.from, node.to);
        } else if (name === 'Blockquote') {
          eachLine(node.from, node.to, () => 'k-quote');
        } else if (name === 'QuoteMark') {
          if (!raw(node.from)) hide(node.from, withSpace(doc, node.to));
        } else if (name === 'FencedCode') {
          eachLine(node.from, node.to, (_n, first, last) => (first || last ? 'k-fence' : 'k-code'));
          return false;
        } else if (name === 'CodeBlock') {
          eachLine(node.from, node.to, () => 'k-code');
          return false;
        } else if (name === 'HorizontalRule') {
          addLine(node.from, 'k-hr');
          if (!raw(node.from)) out.push(Decoration.replace({ widget: new Rule() }).range(node.from, node.to));
        } else if (name === 'ListItem') {
          addLine(node.from, 'k-li');
        } else if (name === 'ListMark') {
          const task = node.node.nextSibling;
          const marker = task?.name === 'Task' ? task.firstChild : null;
          if (marker?.name === 'TaskMarker') {
            const done = /x/i.test(doc.sliceString(marker.from, marker.to));
            if (done) addLine(node.from, 'is-done');
            if (!raw(node.from)) {
              out.push(Decoration.replace({ widget: new Checkbox(done) }).range(node.from, withSpace(doc, marker.to)));
            }
          } else if (!raw(node.from)) {
            const text = doc.sliceString(node.from, node.to);
            const shown = /^\d/.test(text) ? text : '–';
            out.push(Decoration.replace({ widget: new Marker(shown) }).range(node.from, withSpace(doc, node.to)));
          }
        }
      },
    });
  }

  for (const [from, set] of classes) {
    const on = active.lines.has(doc.lineAt(from).number);
    let list = [...set].filter(Boolean);
    if (on) list = [...list.filter((c) => RAW_KEEPS.test(c)), active.single ? 'is-active' : 'is-raw'];
    if (list.length) out.push(Decoration.line({ class: list.join(' ') }).range(from));
  }
  return Decoration.set(out, true);
}

const refresh = StateEffect.define<null>();

/** How long after a click the line waits to turn raw, so a double-click
 *  still lands on the word it was aimed at. */
const SETTLE = 250;

/** Styles Markdown in place and hides its markers, except on the lines being edited. */
export const livePreview = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    /** Raw lines kept as they were while the mouse is pressed, so text does not move under it. */
    frozen: Active | null = null;
    timer = 0;

    constructor(readonly view: EditorView) {
      this.decorations = build(view, activeLines(view.state));
    }

    update(u: ViewUpdate) {
      if (u.docChanged) this.thaw();
      const modeChanged = u.startState.field(modeField) !== u.state.field(modeField);
      const refreshed = u.transactions.some((t) => t.effects.some((e) => e.is(refresh)));
      if (u.docChanged || u.selectionSet || u.viewportChanged || modeChanged || refreshed ||
        syntaxTree(u.state) !== syntaxTree(u.startState)) {
        this.decorations = build(u.view, this.frozen ?? activeLines(u.state));
      }
    }

    freeze() {
      window.clearTimeout(this.timer);
      this.frozen ??= activeLines(this.view.state);
      document.addEventListener('mouseup', this.release, { once: true });
    }

    release = () => {
      window.clearTimeout(this.timer);
      this.timer = window.setTimeout(() => {
        this.frozen = null;
        this.view.dispatch({ effects: refresh.of(null) });
      }, SETTLE);
    };

    thaw() {
      window.clearTimeout(this.timer);
      this.frozen = null;
    }

    destroy() {
      window.clearTimeout(this.timer);
      document.removeEventListener('mouseup', this.release);
    }
  },
  {
    decorations: (v) => v.decorations,
    eventHandlers: {
      mousedown(e) {
        if (e.button === 0) this.freeze();
      },
      // a line that grows or shrinks moves the text below it once its transition ends
      transitionend() {
        this.view.requestMeasure();
      },
    },
  },
);
