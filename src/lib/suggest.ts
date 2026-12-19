import {
  acceptCompletion, autocompletion, closeCompletion, Completion, CompletionContext, CompletionResult,
  completionStatus, moveCompletionSelection, pickedCompletion, startCompletion,
} from '@codemirror/autocomplete';
import { syntaxTree } from '@codemirror/language';
import { Prec, Text } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import nspell from 'nspell';
import { live } from './prefs';

/** Shown at most, so the list stays a glance. */
const MAX = 6;
/** Letters typed before words are offered. */
const MIN_PREFIX = 3;

interface Speller {
  correct(word: string): boolean;
  suggest(word: string): string[];
  /** Dictionary words, lower case, sorted. */
  words: string[];
}

let speller: Speller | null = null;
let loading: Promise<void> | null = null;

/** Loads the English dictionary in the background; until then only the document's words are offered. */
export function loadDictionary(): Promise<void> {
  loading ??= (async () => {
    const [aff, dic] = await Promise.all([
      import('@dictionary-en/index.aff?raw').then((m) => m.default),
      import('@dictionary-en/index.dic?raw').then((m) => m.default),
    ]);
    const spell = nspell(aff, dic);
    const words = new Set<string>();
    for (const line of dic.split('\n').slice(1)) {
      const w = line.split('/')[0].trim();
      if (/^[a-z][a-z']*$/.test(w)) words.add(w);
    }
    speller = {
      correct: (w) => spell.correct(w),
      suggest: (w) => spell.suggest(w),
      words: [...words].sort(),
    };
  })();
  return loading;
}

/** For tests: a small speller in place of the dictionary. */
export function setSpeller(s: Speller | null) {
  speller = s;
}

const WORD = /[A-Za-z][A-Za-z']*/g;

/** How often each word appears in the document, so the writer's own words come first. */
function documentWords(doc: Text, skip: { from: number; to: number }) {
  const counts = new Map<string, number>();
  let pos = 0;
  for (const line of doc.iterLines()) {
    for (const m of line.matchAll(WORD)) {
      const at = pos + m.index;
      if (at === skip.from || (at >= skip.from && at < skip.to)) continue;
      const w = m[0];
      if (w.length >= MIN_PREFIX) counts.set(w, (counts.get(w) ?? 0) + 1);
    }
    pos += line.length + 1;
  }
  return counts;
}

function startingWith(sorted: string[], prefix: string): string[] {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < prefix) lo = mid + 1;
    else hi = mid;
  }
  const out: string[] = [];
  for (let i = lo; i < sorted.length && sorted[i].startsWith(prefix); i++) out.push(sorted[i]);
  return out;
}

/** Keeps the capitals the writer typed: "Wri" suggests "Written", "WRI" suggests "WRITTEN". */
function caseLike(typed: string, word: string) {
  if (typed.length > 1 && typed === typed.toUpperCase()) return word.toUpperCase();
  if (typed[0] === typed[0].toUpperCase()) return word[0].toUpperCase() + word.slice(1);
  return word;
}

/** Code, link targets and the like are not prose. */
function inProse(ctx: CompletionContext, pos: number) {
  // inline code being typed has no closing backtick yet, so the parser doesn't see it
  const line = ctx.state.doc.lineAt(pos);
  if ((ctx.state.sliceDoc(line.from, pos).match(/`/g)?.length ?? 0) % 2) return false;
  for (let n: ReturnType<ReturnType<typeof syntaxTree>['resolveInner']> | null = syntaxTree(ctx.state).resolveInner(pos, -1); n; n = n.parent) {
    if (['InlineCode', 'FencedCode', 'CodeBlock', 'URL', 'HTMLTag', 'Autolink'].includes(n.name)) return false;
  }
  return true;
}

const misspelled = (word: string, counts: Map<string, number>) =>
  !!speller && word.length >= MIN_PREFIX && !speller.correct(word) && (counts.get(word) ?? 0) < 2;

const fixes = (word: string): Completion[] =>
  (speller?.suggest(word) ?? []).slice(0, MAX).map((label, i) => ({
    label,
    detail: i === 0 ? 'fix' : undefined,
    type: 'fix',
    boost: 99 - i,
  }));

/** Replaces a word behind the caret, leaving the caret where it is. */
const fixBehind = (label: string) => (view: EditorView, _c: Completion, from: number, to: number) => {
  const changes = view.state.changes({ from, to, insert: label });
  view.dispatch({
    changes,
    selection: { anchor: changes.mapPos(view.state.selection.main.head, 1) },
    annotations: pickedCompletion.of(_c),
    userEvent: 'input.complete',
  });
};

/** Puts in the word being typed and the space after it, so writing goes straight on.
 *  If a space or punctuation already follows, the caret moves past a space instead. */
const finishWord = (view: EditorView, c: Completion, from: number, to: number) => {
  const next = view.state.sliceDoc(to, to + 1);
  const space = next === '' || !/[\s.,;:!?)\]'"]/.test(next);
  const insert = c.label + (space ? ' ' : '');
  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: from + insert.length + (next === ' ' ? 1 : 0) },
    annotations: pickedCompletion.of(c),
    userEvent: 'input.complete',
  });
};

/** Offers words as you type, and spelling fixes for a word that looks mistyped,
 *  including the word just finished when the caret has moved past it. */
export function wordSource(ctx: CompletionContext): CompletionResult | null {
  if (!live.suggest || !inProse(ctx, ctx.pos)) return null;
  const word = ctx.matchBefore(/[A-Za-z][A-Za-z']*$/);
  if (word && ctx.pos < ctx.state.doc.length && /[A-Za-z']/.test(ctx.state.sliceDoc(ctx.pos, ctx.pos + 1))) return null;

  if (!word) {
    // just after a finished word: offer fixes for it if it looks wrong
    const done = ctx.matchBefore(/[A-Za-z][A-Za-z']*[ ,.;:!?)]$/);
    if (!done) return null;
    const text = done.text.slice(0, -1);
    const counts = documentWords(ctx.state.doc, { from: done.from, to: done.to });
    if (!misspelled(text, counts)) return null;
    // the caret stays where it is, after the space, so writing goes on
    const options = fixes(text).map((o) => ({ ...o, apply: fixBehind(o.label) }));
    return options.length ? { from: done.from, to: done.from + text.length, options, filter: false } : null;
  }

  if (word.text.length < MIN_PREFIX && !ctx.explicit) return null;
  const typed = word.text;
  const lower = typed.toLowerCase();
  const counts = documentWords(ctx.state.doc, word);
  const seen = new Set<string>([lower]);
  const options: Completion[] = [];
  const add = (label: string, boost: number, detail?: string) => {
    const key = label.toLowerCase();
    if (seen.has(key) || options.length >= MAX * 2) return;
    seen.add(key);
    options.push({ label: caseLike(typed, label), boost, detail, type: 'word' });
  };

  // the writer's own words first, most used first
  [...counts]
    .filter(([w]) => w.toLowerCase().startsWith(lower))
    .sort((a, b) => b[1] - a[1])
    .forEach(([w, n]) => add(w, 50 + Math.min(n, 40)));
  // then dictionary words, shortest first
  if (speller) {
    startingWith(speller.words, lower)
      .sort((a, b) => a.length - b.length || a.localeCompare(b))
      .slice(0, MAX * 2)
      .forEach((w, i) => add(w, 20 - i));
  }
  // nothing starts this way: it is probably mistyped
  if (!options.length && misspelled(typed, counts)) options.push(...fixes(typed));
  if (!options.length) return null;
  options.sort((a, b) => (b.boost ?? 0) - (a.boost ?? 0));
  for (const o of options) o.apply = finishWord;
  // an explicit end, so a list still showing after a space doesn't replace the space too;
  // and once a non-letter is typed the sources run again, for the finished word
  return { from: word.from, to: word.to, options: options.slice(0, MAX), filter: false, validFor: /^[A-Za-z][A-Za-z']*$/ };
}

/** Tab takes a suggestion; Enter and Space stay plain typing, so suggestions never get in the way. */
export const suggestions = [
  autocompletion({
    override: [wordSource],
    activateOnTyping: true,
    defaultKeymap: false,
    icons: false,
    closeOnBlur: true,
    maxRenderedOptions: MAX,
  }),
  Prec.highest(
    keymap.of([
      { key: 'Tab', run: acceptCompletion },
      { key: 'ArrowDown', run: (v) => completionStatus(v.state) === 'active' && moveCompletionSelection(true)(v) },
      { key: 'ArrowUp', run: (v) => completionStatus(v.state) === 'active' && moveCompletionSelection(false)(v) },
      { key: 'Escape', run: closeCompletion },
      { key: 'Ctrl-Space', run: startCompletion },
    ]),
  ),
];
