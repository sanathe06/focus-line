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
      { text: 'a ' },
      { text: 'b', style: 'bold' },
      { text: ' ' },
      { text: 'c', style: 'code' },
      { text: ' ' },
      { text: 'd', style: 'link' },
    ]);
  });
});

describe('editing', () => {
  it('wraps and unwraps a selection', () => {
    const on = edits.wrap([line('word')], 0, 0, 4, '**');
    expect([on.blocks[0].text, on.start, on.end]).toEqual(['**word**', 2, 6]);
    expect(edits.wrap(on.blocks, 0, 2, 6, '**').blocks[0].text).toBe('word');
    // italic inside bold adds a marker instead of eating the bold one
    expect(edits.wrap(on.blocks, 0, 2, 6, '*').blocks[0].text).toBe('***word***');
  });

  it('toggles a line prefix', () => {
    expect(edits.prefix([line('a')], 0, 1, 1, '- ').blocks[0].text).toBe('- a');
    expect(edits.prefix([line('- a')], 0, 3, 3, '- ').blocks[0].text).toBe('a');
    expect(edits.prefix([line('- a')], 0, 3, 3, '## ').blocks[0].text).toBe('## a');
  });

  it('continues lists on Enter and ends them on an empty item', () => {
    expect(texts(edits.enter([line('3. a')], 0, 4, 4).blocks)).toEqual(['3. a', '4. ']);
    expect(texts(edits.enter([line('- [x] a')], 0, 7, 7).blocks)).toEqual(['- [x] a', '- [ ] ']);
    expect(texts(edits.enter([line('- ')], 0, 2, 2).blocks)).toEqual(['']);
  });

  it('splits pasted text into lines and joins lines', () => {
    const r = edits.change([line('ab', 2)], 0, 'a1\n2b', 4);
    expect([texts(r.blocks), r.active, r.start, r.blocks[0].gap]).toEqual([['a1', '2b'], 1, 1, 2]);
    expect(texts(edits.join(r.blocks, 0).blocks)).toEqual(['a12b']);
  });
});
