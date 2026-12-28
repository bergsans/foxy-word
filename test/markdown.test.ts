import { describe, expect, it } from 'vitest';
import { newMeta } from '../src/shared/document';
import { BODY, OBJECT, SOFT_BREAK, type Para } from '../src/shared/rich';
import { readDocx } from '../src/renderer/formats/docx-read';
import { writeDocx } from '../src/renderer/formats/docx-write';
import { fromMarkdown, toMarkdown } from '../src/renderer/formats/markdown';

const meta = newMeta('Literata', 'indent');
const read = (source: string) => fromMarkdown(source, meta);
const marked = (source: string, mark: string) => {
  const { text, spans } = read(source);
  return spans.filter((s) => s.mark === mark).map((s) => text.slice(s.from, s.to));
};
const back = (source: string) => toMarkdown(read(source)).text;

describe('reading Markdown', () => {
  it('makes one line of every paragraph', () => {
    const { text, lines } = read('# Räven\n\nFörsta raden\nfortsätter här.\n\nAndra stycket.\n');
    expect(text).toBe('Räven\nFörsta raden fortsätter här.\nAndra stycket.');
    expect(lines.map((l) => l.style)).toEqual(['h1', 'body', 'body']);
  });
  it('understands marks, also inside each other', () => {
    expect(marked('en **fet och *kursiv* räv** här', 'bold')).toEqual(['fet och kursiv räv']);
    expect(marked('en **fet och *kursiv* räv** här', 'italic')).toEqual(['kursiv']);
    expect(marked('~~bort~~ och `kod *här*` och <u>under</u> och <mark>gult</mark>', 'code')).toEqual(['kod *här*']);
    expect(marked('~~bort~~ och <u>under</u> och <mark>gult</mark>', 'underline')).toEqual(['under']);
    expect(read('fri\\*stående &amp; &eacute;n').text).toBe('fri*stående & én');
  });
  it('reads links of every kind', () => {
    const { text, spans } = read('[räv](https://r.se) och <https://a.se> och [ref][x]\n\n[x]: https://x.se');
    expect(text).toBe('räv och https://a.se och ref');
    expect(spans.filter((s) => s.mark === 'link').map((s) => s.value)).toEqual(['https://r.se', 'https://a.se', 'https://x.se']);
  });
  it('reads lists in lists', () => {
    const { text, lines } = read('- ett\n- två\n  1. inre\n  2. till\n\n  mer om två\n- [x] klar');
    expect(text.split('\n')).toEqual(['ett', 'två', 'inre', 'till', 'mer om två', '☑ klar']);
    expect(lines.map((l) => [l.list, l.level ?? 0])).toEqual([['bullet', 0], ['bullet', 0], ['number', 1], ['number', 1], [undefined, 1], ['bullet', 0]]);
  });
  it('reads quotes, code, rules and hard line breaks', () => {
    const { text, lines } = read('> en rad\n> till rad\n>\n> nytt stycke\n\n```js\na\n  b\n```\n\n---\n\nen\\\nrad');
    expect(text.split('\n')).toEqual(['en rad till rad', 'nytt stycke', 'a', '  b', '* * *', `en${SOFT_BREAK}rad`]);
    expect(lines.map((l) => l.style)).toEqual(['quote', 'quote', 'code', 'code', 'body', 'body']);
  });
  it('makes tables that Word can show', () => {
    const { text, meta: { objects } } = read('| a | b |\n|---|---|\n| 1 |  |\n| **x** | y |');
    expect(text).toBe(OBJECT);
    expect(Object.values(objects)[0].rows).toEqual([['a', 'b'], ['1', ''], ['x', 'y']]);
  });
  it('takes the title from the settings at the top', () => {
    const { text, lines } = read('---\ntitle: "Räven"\ndate: 2026\n---\n\nHej');
    expect(text).toBe('Räven\nHej');
    expect(lines[0].style).toBe('title');
  });
  describe('notes', () => {
    const notes = (source: string) => {
      const { text, spans, meta: { objects } } = read(source);
      return { text: text.replaceAll(OBJECT, '¤'), notes: spans.filter((s) => s.mark === 'object').map((s) => objects[s.value].note?.text) };
    };
    it('belong to their marks, wherever they are written', () => {
      expect(notes('En hatt.[^1] Och en pipa[^pipa].\n\n[^1]: Köpt på auktion.\n[^pipa]: Ärvd.\n')).toEqual({ text: 'En hatt.¤ Och en pipa¤.', notes: ['Köpt på auktion.', 'Ärvd.'] });
      expect(notes('Först.[^a]\n[^a]: Mitt i.\n\nSedan.[^a]')).toEqual({ text: 'Först.¤\nSedan.¤', notes: ['Mitt i.', 'Mitt i.'] });
    });
    it('may have several paragraphs, and lines that are divided', () => {
      expect(notes('Hatt.[^1]\n\n[^1]: Ett\nstycke.\n\n    Ett till.\n\n    - en lista\n\nTexten igen.')).toEqual({ text: 'Hatt.¤\nTexten igen.', notes: ['Ett stycke.\nEtt till.\nen lista'] });
      expect(back('Hatt.[^1]\n\n[^1]: *Ett* stycke.\n\n    Ett [till](https://a.se).\n')).toBe('Hatt.[^1]\n\n[^1]: *Ett* stycke.\n\n    Ett [till](https://a.se).\n');
    });
    it('are only that when there are two halves', () => {
      expect(notes('Ingen.[^1] `[^2]`\n\n[^2]: Kvar.')).toEqual({ text: 'Ingen.[^1] [^2]\n[^2]: Kvar.', notes: [] });
      expect(back('Ingen.\\[^1]\n\n[^1]: Kvar.\n')).toBe('Ingen.\\[^1]\n\n\\[^1]: Kvar.\n');
    });
    it('go into a Word file and come out of it', () => {
      const source = '# Hatten\n\nDen var **liten**[^1] och *sned*.[^2]\n\n[^1]: Ett nummer.\n\n[^2]: Se *Räven och tangenten*.\n';
      expect(toMarkdown(readDocx(writeDocx(read(source)))).text).toBe(source);
    });
  });
  it('survives an empty file', () => {
    expect(read('')).toMatchObject({ text: '', spans: [] });
    expect(back('')).toBe('');
  });
});

describe('writing Markdown', () => {
  it.each([
    '# Räven\n\nEn **fet och *kursiv* räv** och ~~bort~~.\n',
    '- ett\n- två\n  1. inre\n  2. till\n- tre\n\nSlut.\n',
    '1. ett\n\n   mer om ett\n2. två\n',
    '> ett citat\\\n> på två rader\n>\n> och ett stycke till\n\nText.\n',
    '```\nkod {\n  mer\n}\n```\n',
    'En [länk **fet**](https://r.se) och `kod`.\n\n---\n\nNy scen.\n',
    '| a | b |\n| --- | --- |\n| 1 | 2 |\n',
    '- [ ] ogjort\n- [x] gjort\n',
    '<u>under</u>, <mark>gult</mark> och H<sub>2</sub>O\n',
  ])('gives back what it read: %j', (source) => {
    expect(back(source)).toBe(source);
  });
  it('makes two paragraphs of one with an empty row in it', () => {
    const write = (text: string, para: Para) => toMarkdown({ text, lines: [para], spans: [], meta }).text;
    const [one, two] = ['A fox\u2028in a hat', 'A fox\u2028\u2028in a hat'];
    expect([write(one, BODY), write(two, BODY)]).toEqual(['A fox\\\nin a hat\n', 'A fox\n\nin a hat\n']);
    expect(write(two, { style: 'quote' })).toBe('> A fox\n>\n> in a hat\n');
    expect(write(two, { style: 'body', list: 'bullet' })).toBe('- A fox\n\n  in a hat\n');
    expect(write(two, { style: 'h2' })).toBe('## A fox\n\nin a hat\n');
    // Bold does not go on from one paragraph into the next, and a program has lines of another kind.
    expect(toMarkdown({ text: two, lines: [BODY], spans: [{ from: 2, to: 9, mark: 'bold', value: '' }], meta }).text).toBe('A **fox**\n\n**in** a hat\n');
    expect(write(two, { style: 'code' })).toBe('```\nA fox\n\nin a hat\n```\n');
    expect(read('A *fox<br><br>in* a hat<br>and a coat')).toMatchObject({ text: 'A fox\n\nin a hat\u2028and a coat', lines: [BODY, BODY, BODY] });
  });
  it('protects signs that would mean something', () => {
    for (const said of ['* inte en lista', '1. inte heller', '# ingen rubrik', '5 * 3 * 2', '*stjärnor*', '_streck_', 'snake_case_namn', '<b>tagg', 'a [b](c)', '`tick`', '> pil', 'C:\\[mapp]', '~~våg~~']) {
      const document = { text: said, lines: [{ style: 'body' as const }], spans: [], meta };
      expect(read(toMarkdown(document).text).text, said).toBe(said);
    }
    expect(toMarkdown({ text: '5 * 3 och snake_case', lines: [{ style: 'body' }], spans: [], meta }).text).toBe('5 * 3 och snake_case\n');
  });
  it('keeps spaces outside the marks', () => {
    expect(toMarkdown({ text: 'en fet räv', lines: [{ style: 'body' }], spans: [{ from: 2, to: 7, mark: 'bold', value: '' }], meta }).text).toBe('en **fet** räv\n');
  });
  it('splits marks that overlap, since Markdown can only nest them', () => {
    const spans = [{ from: 0, to: 6, mark: 'bold' as const, value: '' }, { from: 3, to: 9, mark: 'italic' as const, value: '' }];
    const { text } = toMarkdown({ text: 'aa bb ccc', lines: [{ style: 'body' }], spans, meta });
    const again = read(text);
    expect(again.text).toBe('aa bb ccc');
    expect(again.spans.map((s) => [s.mark, again.text.slice(s.from, s.to)])).toEqual([['bold', 'aa bb'], ['italic', 'bb'], ['italic', 'ccc']]);
  });
  it('says what it could not take along', () => {
    const document = { text: 'mitt\nen\fsida', lines: [{ style: 'body' as const, align: 'justify' as const }, { style: 'body' as const }], spans: [{ from: 0, to: 4, mark: 'font' as const, value: 'Go' }], meta };
    expect(toMarkdown(document).lost).toEqual(['justering', 'typsnitt, storlek och färg', 'sidbrytningar']);
  });
});
