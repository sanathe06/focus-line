import { describe, expect, it } from 'vitest';
import * as edits from './editing';
import { classify, inline, line, parse, serialize } from './markdown';
import { sampleDocs } from './sample';

const texts = (b: { text: string }[]) => b.map((x) => x.text);

describe('parse and serialize', () => {
  it('round-trips the samples', () => {
    for (const doc of Object.values(sampleDocs())) expect(serialize(parse(doc))).toBe(doc);
  });

  it('keeps the file\'s own blank lines', () => {
    for (const src of [
      'a hard\nwrapped paragraph\n',
      '- one\n\n- loose list\n',
      'a\n\n\n\nb\n',
      '\ntop\n# h\ntext\n',
      '```js\nconst a = 1;\n\nrun();\n```\n\nafter\n',
    ]) {
      expect(serialize(parse(src))).toBe(src);
    }
  });

  it('separates new lines with a blank one, except inside lists', () => {
    expect(serialize([line('# T'), line('p'), line('- a'), line('- b'), line('')])).toBe('# T\n\np\n\n- a\n- b\n');
  });

  it('treats an empty document as one empty line', () => {
    expect(texts(parse(''))).toEqual(['']);
    expect(serialize(parse(''))).toBe('');
  });
});

describe('classify and inline', () => {
  it('reads line kinds, leaving fenced text alone', () => {
    expect(classify(['## a', '- [x] b', '2. c', '> d', '---', '```', '# not', '```']).map((i) => i.kind)).toEqual(
      ['h2', 'task', 'ol', 'quote', 'hr', 'fence', 'code', 'fence'],
    );
  });

  it('splits inline styles', () => {
    expect(inline('a **b** `c` [d](e)')).toEqual([
      { text: 'a ', from: 0 },
      { text: 'b', from: 4, style: 'bold' },
      { text: ' ', from: 7 },
      { text: 'c', from: 9, style: 'code' },
      { text: ' ', from: 11 },
      { text: 'd', from: 13, style: 'link' },
    ]);
  });
});

const one = (a: number, b = a, from = 0) => ({ from, to: from, a, b });

describe('editing one line', () => {
  it('wraps and unwraps a selection', () => {
    const on = edits.wrap([line('word')], one(0, 4), '**');
    expect([on.blocks[0].text, on.start, on.end]).toEqual(['**word**', 2, 6]);
    expect(edits.wrap(on.blocks, one(2, 6), '**').blocks[0].text).toBe('word');
    // italic inside bold adds a marker instead of eating the bold one
    expect(edits.wrap(on.blocks, one(2, 6), '*').blocks[0].text).toBe('***word***');
  });

  it('toggles a line prefix', () => {
    expect(edits.prefix([line('a')], one(1), '- ').blocks[0].text).toBe('- a');
    expect(edits.prefix([line('- a')], one(3), '- ').blocks[0].text).toBe('a');
    const h = edits.prefix([line('- a')], one(3), '## ');
    expect([h.blocks[0].text, h.start]).toEqual(['## a', 4]);
  });

  it('continues lists on Enter and ends them on an empty item', () => {
    expect(texts(edits.enter([line('3. a')], one(4)).blocks)).toEqual(['3. a', '4. ']);
    expect(texts(edits.enter([line('- [x] a')], one(7)).blocks)).toEqual(['- [x] a', '- [ ] ']);
    expect(texts(edits.enter([line('- ')], one(2)).blocks)).toEqual(['']);
  });

  it('splits typed newlines into lines and joins lines', () => {
    const r = edits.change([line('ab', 2)], { from: 0, to: 0 }, 'a1\n2b', 4);
    expect([texts(r.blocks), r.active, r.last, r.start, r.blocks[0].gap]).toEqual([['a1', '2b'], 1, 1, 1, 2]);
    expect(texts(edits.join(r.blocks, 0).blocks)).toEqual(['a12b']);
  });
});

describe('editing across lines', () => {
  const doc = () => [line('# T', 0), line('one', 1), line('two', 3), line('three', 1)];

  it('maps offsets in the joined text to lines', () => {
    expect(edits.locate(doc(), 1, 6)).toEqual([2, 2]);
    expect(edits.offsetOf(doc(), 1, 2, 2)).toBe(6);
    expect(edits.joined(doc(), 1, 3)).toBe('one\ntwo\nthree');
  });

  it('keeps the spacing of lines an edit leaves alone', () => {
    const r = edits.change(doc(), { from: 1, to: 3 }, 'one\ntwX\nthree', 7);
    expect(r.blocks.map((b) => [b.text, b.gap])).toEqual([['# T', 0], ['one', 1], ['twX', 3], ['three', 1]]);
    expect([r.active, r.last, r.start]).toEqual([2, 2, 3]);
  });

  it('deletes and replaces a selection spanning lines', () => {
    // "o|ne\ntwo\nth|ree"
    const r = edits.replaceSelection(doc(), { from: 1, to: 3, a: 1, b: 10 }, 'X');
    expect(texts(r.blocks)).toEqual(['# T', 'oXree']);
    expect([r.active, r.start]).toEqual([1, 2]);
    const e = edits.enter(doc(), { from: 1, to: 3, a: 1, b: 10 });
    expect(texts(e.blocks)).toEqual(['# T', 'o', 'ree']);
  });

  it('styles each line of a selection', () => {
    const w = edits.wrap(doc(), { from: 1, to: 2, a: 1, b: 7 }, '**');
    expect(texts(w.blocks)).toEqual(['# T', 'o**ne**', '**two**', 'three']);
    expect(edits.prefix(doc(), { from: 1, to: 3, a: 0, b: 9 }, '1. ').blocks.map((b) => b.text)).toEqual(
      ['# T', '1. one', '2. two', '3. three'],
    );
    const bullets = edits.prefix(doc(), { from: 1, to: 2, a: 0, b: 5 }, '- ');
    expect(texts(edits.prefix(bullets.blocks, { from: 1, to: 2, a: 0, b: bullets.end }, '- ').blocks)).toEqual(texts(doc()));
  });

  it('copies Markdown with the file\'s blank lines and pastes it back', () => {
    const copied = edits.copyText(doc(), { from: 0, to: 3, a: 2, b: 14 });
    expect(copied).toBe('T\n\none\n\n\n\ntwo\n\nth');
    const pasted = edits.paste([line('[]', 0)], one(1), copied);
    expect(pasted.blocks.map((b) => [b.text, b.gap])).toEqual([['[T', 0], ['one', 1], ['two', 3], ['th]', 1]]);
    expect([pasted.active, pasted.start]).toEqual([3, 2]);
  });
});
