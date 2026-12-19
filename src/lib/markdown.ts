/** One line of the document. `gap` is the number of blank lines before it in the
 *  source file, or null for a line created in the editor. */
export interface Block {
  text: string;
  gap: number | null;
}

export type Kind =
  | 'h1' | 'h2' | 'h3' | 'hr' | 'task' | 'ul' | 'ol' | 'quote' | 'p' | 'blank' | 'fence' | 'code';

export interface LineInfo {
  kind: Kind;
  body: string;
  done?: boolean;
  num?: string;
}

export const line = (text: string, gap: number | null = null): Block => ({ text, gap });

export function classify(texts: string[]): LineInfo[] {
  let fence = false;
  return texts.map((t): LineInfo => {
    let m: RegExpExecArray | null;
    if (/^```/.test(t)) {
      fence = !fence;
      return { kind: 'fence', body: t };
    }
    if (fence) return { kind: 'code', body: t };
    if ((m = /^(#{1,3})\s+(.*)$/.exec(t))) return { kind: `h${m[1].length}` as Kind, body: m[2] };
    if (/^(-{3,}|\*{3,})\s*$/.test(t)) return { kind: 'hr', body: '' };
    if ((m = /^[-*]\s+\[([ xX])\]\s+(.*)$/.exec(t))) return { kind: 'task', done: m[1] !== ' ', body: m[2] };
    if ((m = /^[-*]\s+(.*)$/.exec(t))) return { kind: 'ul', body: m[1] };
    if ((m = /^(\d+)\.\s+(.*)$/.exec(t))) return { kind: 'ol', num: m[1], body: m[2] };
    if ((m = /^>\s?(.*)$/.exec(t))) return { kind: 'quote', body: m[1] };
    return { kind: t.trim() ? 'p' : 'blank', body: t };
  });
}

export const isList = (k: Kind | null) => k === 'ul' || k === 'ol' || k === 'task';
export const isCode = (k: Kind | null) => k === 'code' || k === 'fence';

export interface Segment {
  text: string;
  /** Where the shown text starts in the line's body, for mapping clicks to the source. */
  from: number;
  style?: 'bolditalic' | 'bold' | 'strike' | 'code' | 'italic' | 'link';
}

export function inline(text: string): Segment[] {
  const re = /\*\*\*(.+?)\*\*\*|\*\*(.+?)\*\*|~~(.+?)~~|`([^`]+)`|\*([^*\s][^*]*?)\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  const styles = ['bolditalic', 'bold', 'strike', 'code', 'italic', 'link'] as const;
  const opening = [3, 2, 2, 1, 1, 1];
  const segs: Segment[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) segs.push({ text: text.slice(last, m.index), from: last });
    const i = styles.findIndex((_, n) => m![n + 1] != null);
    segs.push({ text: m[i + 1], from: m.index + opening[i], style: styles[i] });
    last = re.lastIndex;
  }
  if (last < text.length) segs.push({ text: text.slice(last), from: last });
  if (!segs.length) segs.push({ text: ' ', from: 0 });
  return segs;
}

/** Splits a file into editable lines. Blank lines outside code fences are not
 *  shown; their count is kept so saving puts them back. */
export function parse(source: string): Block[] {
  const lines = source.replace(/\r/g, '').split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  const out: Block[] = [];
  let fence = false;
  let gap = 0;
  for (const l of lines) {
    const marker = /^```/.test(l);
    if (marker || fence || l.trim()) {
      out.push({ text: l, gap });
      gap = 0;
    } else {
      gap++;
    }
    if (marker) fence = !fence;
  }
  return out.length ? out : [line('')];
}

export function serialize(blocks: Block[]): string {
  const infos = classify(blocks.map((b) => b.text));
  let out = '';
  let prev: Kind | null = null;
  let inFence = false;
  blocks.forEach((b, i) => {
    const k = infos[i].kind;
    if (k === 'blank') return;
    if (prev === null) {
      out += '\n'.repeat(b.gap ?? 0) + b.text;
    } else {
      const tight = inFence || (isList(prev) && isList(k)) || (prev === 'quote' && k === 'quote');
      out += '\n'.repeat(1 + (b.gap ?? (tight ? 0 : 1))) + b.text;
    }
    if (k === 'fence') inFence = !inFence;
    prev = k;
  });
  return out ? out + '\n' : '';
}

export function countWords(markdown: string): number {
  return markdown.replace(/[#>*`~[\]()_-]/g, ' ').split(/\s+/).filter(Boolean).length;
}
