import { readFileSync } from 'node:fs';
import { unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { readDocx } from '../src/renderer/formats/docx-read';
import { writeDocx, obfuscate } from '../src/renderer/formats/docx-write';
import { newNote, noteMarks, noteNumbers, noteOf, noteText } from '../src/renderer/formats/notes';
import { newMeta, type DocObject, type RichDocument } from '../src/shared/document';
import { BODY, OBJECT, type Span } from '../src/shared/rich';

const open = (name: string) => new Uint8Array(readFileSync(`test/fixtures/${name}.docx`));
const xml = (file: Uint8Array, part = 'word/document.xml') => new TextDecoder().decode(unzipSync(file)[part]);
/** Everything that can be compared after a trip through a file. Ids of objects are given out anew. */
const model = (doc: RichDocument) => ({
  text: doc.text,
  lines: doc.lines,
  spans: doc.spans.map((s) => (s.mark === 'object' || s.mark === 'anchor' ? { ...s, value: doc.meta.objects[s.value].xml } : s)),
  meta: { font: doc.meta.font, size: doc.meta.size, paragraphs: doc.meta.paragraphs },
});
const marked = (doc: RichDocument) => doc.spans.map((s) => `${s.mark}:${doc.text.slice(s.from, s.to)}`);

describe.each(['pandoc', 'js', 'libre'])('a file from another program (%s)', (name) => {
  const file = open(name);
  const doc = readDocx(file);
  it('is the same after being opened and saved', () => {
    expect(model(readDocx(writeDocx(doc)))).toEqual(model(doc));
  });
  it('keeps every other part of the file byte for byte', () => {
    const before = unzipSync(file);
    const after = unzipSync(writeDocx(doc));
    const touched = ['word/document.xml', '[Content_Types].xml', 'word/_rels/document.xml.rels'];
    for (const [part, data] of Object.entries(before)) {
      if (part.endsWith('/') || touched.includes(part)) continue;
      expect(after[part], part).toEqual(data);
    }
    expect(Object.keys(after).sort()).toEqual(Object.keys(before).filter((p) => !p.endsWith('/')).sort());
  });
  it('keeps footnotes, pictures, tables, comments and sections', () => {
    const [before, after] = [xml(file), xml(writeDocx(doc))];
    for (const tag of ['w:tbl', 'w:drawing', 'w:footnoteReference', 'w:sectPr', 'w:commentReference', 'w:del', 'w:ins', 'w:bookmarkStart', 'm:oMath', 'w:fldChar', 'w:headerReference', 'w:hyperlink'])
      expect(after.split(`<${tag}`).length, tag).toBe(before.split(`<${tag}`).length);
  });
});

describe('what the reader understands', () => {
  it('files from docx-js', () => {
    const doc = readDocx(open('js'));
    expect(doc.meta).toMatchObject({ font: 'Georgia', size: 11.5, paragraphs: 'indent' });
    expect(doc.lines[0].style).toBe('h1');
    expect(doc.text).toContain('Text med fet och röd kapitäl samt infogat slut.');
    expect(marked(doc)).toEqual(expect.arrayContaining(['bold:fet', 'color: och röd kapitäl', 'ins:infogat', 'link:en länk']));
    expect(doc.lines.filter((p) => p.list).map((p) => p.level ?? 0)).toEqual([0, 1, 0]);
    const objects = Object.values(doc.meta.objects);
    expect(objects.find((o) => o.kind === 'table')?.rows).toEqual([['A', 'B'], ['C', 'D']]);
    expect(objects.find((o) => o.kind === 'image')).toMatchObject({ label: 'En räv', width: 112.5, height: 67.5 });
  });
  it('files from pandoc', () => {
    const doc = readDocx(open('pandoc'));
    expect(doc.lines.find((_, i) => doc.text.split('\n')[i] === 'En titel')?.style).toBe('title');
    expect(marked(doc)).toEqual(expect.arrayContaining(['bold:fetstil', 'italic:kursiv', 'code:kod', 'strike:struket', 'link:länk']));
    expect(Object.values(doc.meta.objects).map((o) => o.kind)).toEqual(expect.arrayContaining(['note', 'formula', 'table', 'image']));
    // Pandoc begins to count at 20 in the file, and still Word shows a 1.
    const numbers = noteNumbers(doc.spans, doc.meta.objects);
    expect([...numbers.values()]).toEqual(['1']);
    expect(noteText(doc.meta, doc.meta.objects[[...numbers.keys()][0]])).toBe('Fotnotens text med kursiv.');
  });
});

describe('empty rows in somebody else’s file', () => {
  const read = (...paragraphs: string[]) => {
    const parts = unzipSync(open('js'));
    const said = new TextDecoder().decode(parts['word/document.xml']);
    parts['word/document.xml'] = new TextEncoder().encode(said.replace(/<w:body>.*<\/w:body>/s, () => `<w:body>${paragraphs.join('')}</w:body>`));
    return readDocx(zipSync(parts));
  };
  const rows = (text: string, about = '') => `<w:p>${about && `<w:pPr>${about}</w:pPr>`}<w:r>${text.split('/').map((row) => `<w:t xml:space="preserve">${row}</w:t>`).join('<w:br/>')}</w:r></w:p>`;
  it('are lines, and what comes after them is too', () => {
    expect(read(rows('A hat//A fox wore it.//The badger did not.'), rows(''), rows('Nobody knows why.')).text.split('\n')).toEqual(['A hat', '', 'A fox wore it.', '', 'The badger did not.', '', 'Nobody knows why.']);
    // Whether they are at the beginning, at the end, or hold something that cannot be seen.
    expect(read(rows('/A hat/')).text).toBe('\nA hat\n');
    expect(read(rows('A hat/ \u00a0/A pipe/\u200b/')).text.split('\n')).toEqual(['A hat', ' \u00a0', 'A pipe', '\u200b', '']);
    // A poem has one paragraph for each verse.
    expect(read(rows('A fox/in a hat//A badger/in a coat')).text).toBe('A fox\u2028in a hat\n\nA badger\u2028in a coat');
  });
  it('do not change what it looks like', () => {
    const { lines } = read(rows('A hat//A pipe', '<w:pStyle w:val="Heading1"/><w:pageBreakBefore/><w:spacing w:before="240"/><w:ind w:left="720" w:right="360" w:hanging="720"/><w:jc w:val="center"/>'));
    expect(lines).toEqual([
      { style: 'h1', align: 'center', rest: '<w:pageBreakBefore/><w:spacing w:before="240"/><w:ind w:left="720" w:right="360" w:hanging="720"/>' },
      ...Array(2).fill({ style: 'h1', align: 'center', rest: '<w:spacing w:before="240"/><w:ind w:left="720" w:right="360"/>' }),
    ]);
    expect(read(rows('One', '<w:ind w:firstLine="400"/>'), rows('Two//Three', '<w:ind w:left="720" w:firstLine="400"/>')).lines.map(({ level, first }) => [level, first])).toEqual([[undefined, true], [1, undefined], [1, undefined], [1, undefined]]);
  });
  it('leave the end of a section where it was', () => {
    const section = '<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/></w:sectPr>';
    const doc = read(rows('A hat//A pipe', `<w:keepNext/>${section}`), rows('A coat'));
    expect(doc.lines.map(({ rest }) => rest)).toEqual(['<w:keepNext/>', '<w:keepNext/>', `<w:keepNext/>${section}`, undefined]);
    expect(xml(writeDocx(doc)).match(/<w:p>.*?<\/w:p>/gs)!.map((each) => [each.includes('<w:sectPr'), each.replace(/<[^>]+>/g, '')])).toEqual([[false, 'A hat'], [false, ''], [true, 'A pipe'], [false, 'A coat']]);
  });
  it('are left alone in a list, where there would be more items', () => {
    const list = '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>';
    expect(read(rows('A hat//and a pipe', list), rows('A coat', list)).text).toBe('A hat\u2028\u2028and a pipe\nA coat');
  });
});

describe('how a paragraph stands', () => {
  /** A file where the title stands in the middle because its style says so, and everything else is straight on both sides. */
  const styled = () => {
    const parts = unzipSync(open('js'));
    const change = (part: string, how: (xml: string) => string) => (parts[part] = new TextEncoder().encode(how(new TextDecoder().decode(parts[part]))));
    const style = (id: string, name: string, jc: string, more = '') => `<w:style w:type="paragraph" w:styleId="${id}"${more}><w:name w:val="${name}"/>${more ? '' : '<w:basedOn w:val="Base"/>'}<w:pPr><w:jc w:val="${jc}"/></w:pPr></w:style>`;
    change('word/styles.xml', () => `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${style('Base', 'Normal', 'both', ' w:default="1"')}${style('Top', 'Title', 'center')}</w:styles>`);
    const line = (text: string, about = '') => `<w:p>${about && `<w:pPr>${about}</w:pPr>`}<w:r><w:t>${text}</w:t></w:r></w:p>`;
    change('word/document.xml', (xml) => xml.replace(/<w:body>.*<\/w:body>/s, `<w:body>${line('Hats', '<w:pStyle w:val="Top"/>')}${line('A fox.')}${line('A badger.', '<w:jc w:val="left"/>')}${line('A weasel.', '<w:jc w:val="end"/>')}</w:body>`));
    return readDocx(zipSync(parts));
  };
  const paragraphs = (doc: RichDocument) => xml(writeDocx(doc)).match(/<w:p>.*?<\/w:p>/gs)!.map((each) => /<w:jc w:val="(\w+)"/.exec(each)?.[1]);
  it('is what its style says, unless it says something else itself', () => {
    const doc = styled();
    expect(doc.lines.map(({ align }) => align)).toEqual(['center', 'justify', undefined, 'right']);
    // What the style says already is not said again, and to the left is something to say here.
    expect(paragraphs(doc)).toEqual([undefined, undefined, 'left', 'right']);
    expect(paragraphs({ ...doc, lines: doc.lines.map((para) => ({ ...para, align: undefined })) })).toEqual(['left', 'left', 'left', 'left']);
    expect(readDocx(writeDocx(doc)).lines).toEqual(doc.lines);
    // A style that the file did not have leans on the one that it had.
    expect(paragraphs({ ...doc, lines: [{ style: 'h1' }, { style: 'h1', align: 'justify' }, ...doc.lines.slice(2)] })).toEqual(['left', undefined, 'left', 'right']);
  });
});

describe('editing somebody else’s file', () => {
  const edit = (name: string, change: (doc: RichDocument) => Partial<RichDocument>) => {
    const doc = readDocx(open(name));
    return writeDocx({ ...doc, ...change(doc) });
  };
  it('adds the styles that are missing, and only those', () => {
    const file = edit('js', (doc) => ({ lines: doc.lines.map((p, i) => (i === 1 ? { style: 'quote' } : i === 2 ? { style: 'h1' } : p)) }));
    expect(xml(file, 'word/styles.xml')).toContain('w:name w:val="Quote"');
    expect(xml(file, 'word/styles.xml').match(/w:styleId="Heading1"/g)).toHaveLength(1);
    expect(readDocx(file).lines.slice(0, 3).map((p) => p.style)).toEqual(['h1', 'quote', 'h1']);
  });
  it('adds a list without disturbing the ones that are there', () => {
    const file = edit('js', (doc) => ({ lines: doc.lines.map((p, i) => (i === 1 || i === 2 ? { style: 'body', list: 'number' } : p)) }));
    const numbering = xml(file, 'word/numbering.xml');
    expect(numbering.lastIndexOf('<w:abstractNum ')).toBeLessThan(numbering.search(/<w:num /));
    expect(readDocx(file).lines.slice(1, 6).map((p) => p.list)).toEqual(['number', 'number', 'number', 'number', 'number']);
    expect(new Set(readDocx(file).lines.slice(1, 6).map((p) => p.numId)).size).toBe(2);
  });
  it('changes the typeface through the document’s ordinary style', () => {
    const file = edit('js', (doc) => ({ meta: { ...doc.meta, font: 'Literata', size: 13 } }));
    expect(readDocx(file).meta).toMatchObject({ font: 'Literata', size: 13 });
  });
  it('drops half a field when the other half is gone', () => {
    const doc = readDocx(open('pandoc'));
    const begin = doc.spans.find((s) => s.mark === 'anchor' && /fldCharType="begin"/.test(doc.meta.objects[s.value].xml));
    const file = writeDocx({ ...doc, spans: doc.spans.filter((s) => s !== begin) });
    const after = xml(file);
    expect((after.match(/fldCharType="begin"/g) ?? []).length).toBe((after.match(/fldCharType="end"/g) ?? []).length);
  });
});

describe('a new file', () => {
  const span = (text: string, word: string, mark: Span['mark'], value = ''): Span => ({ from: text.indexOf(word), to: text.indexOf(word) + word.length, mark, value });
  it('comes back as it was', () => {
    const text = 'Titel\nEtt “stycke” med <tecken> & annat.\nNästa\tmed tabb\u2028och radbrytning.\n\nEfter tomrad\nett\ntvå\nInut\nslut\fny sida';
    const doc: RichDocument = {
      text,
      lines: [{ style: 'title' }, BODY, BODY, BODY, BODY, { style: 'body', list: 'bullet' }, { style: 'body', list: 'bullet', level: 1 }, { style: 'body', level: 1, align: 'right' }, { style: 'code' }],
      spans: [span(text, 'stycke', 'bold'), span(text, 'tabb', 'font', 'EB Garamond'), span(text, 'annat', 'size', '20'), span(text, 'tomrad', 'link', 'https://a.se/?x=1&y=2'), span(text, 'Efter', 'color', 'ff0000')].sort((a, b) => a.from - b.from),
      meta: newMeta('Literata', 'indent'),
    };
    const back = readDocx(writeDocx(doc));
    expect(back.text).toBe(text);
    expect(back.spans).toEqual(doc.spans);
    expect(back.lines.map(({ numId: _, ...p }) => p)).toEqual(doc.lines);
    expect(back.meta).toMatchObject({ font: 'Literata', size: 12, paragraphs: 'indent' });
    // Saving it again, now as a file that was opened, changes nothing.
    expect(model(readDocx(writeDocx(back)))).toEqual(model(back));
  });
  it('with empty rows inside a paragraph has several', () => {
    const text = '\nThe Possibility Hat\u2028\u2028A fox wore it.\u2028He did.\u2028\u2028\u2028The badger did not.';
    const doc: RichDocument = { text, lines: [BODY, { style: 'body', align: 'center' }], spans: [span(text, 'fox', 'bold'), span(text, 'He did.\u2028\u2028\u2028The', 'italic')], meta: newMeta('ET Book', 'indent') };
    const mended = readDocx(writeDocx(doc));
    expect(mended.text).toBe('\nThe Possibility Hat\n\nA fox wore it.\u2028He did.\n\n\nThe badger did not.');
    expect(mended.lines).toEqual([BODY, ...Array(6).fill({ style: 'body', align: 'center' })]);
    // It is mended for good when it has been saved.
    const again = readDocx(writeDocx(mended));
    expect([again.text, again.lines, marked(again).slice(0, 2)]).toEqual([mended.text, mended.lines, ['bold:fox', 'italic:He did.']]);
    // In a list, Shift+Enter puts it there.
    const item: RichDocument = { text: 'A hat\u2028\u2028and a pipe\nA badger', lines: [{ style: 'body', list: 'bullet' }, { style: 'body', list: 'bullet' }], spans: [], meta: doc.meta };
    expect(readDocx(writeDocx(item)).text).toBe(item.text);
  });
  it('an empty one is still a document', () => {
    const file = writeDocx({ text: '', lines: [BODY], spans: [], meta: newMeta('Literata', 'space') });
    expect(readDocx(file)).toMatchObject({ text: '', meta: { paragraphs: 'space' } });
  });
  it('leaves out characters that XML cannot hold', () => {
    const file = writeDocx({ text: 'a\u0001b\ud800c', lines: [BODY], spans: [], meta: newMeta('Go', 'indent') });
    expect(readDocx(file).text).toBe('abc');
  });
  it('says which language it is in, so that Word spells it right', () => {
    const language = (text: string) => {
      const file = writeDocx({ text, lines: [BODY], spans: [], meta: newMeta('Go', 'indent') });
      return [/<w:lang w:val="([^"]+)"/.exec(xml(file, 'word/styles.xml'))?.[1], /<w:themeFontLang w:val="([^"]+)"/.exec(xml(file, 'word/settings.xml'))?.[1]];
    };
    expect(language('This is not a long text, and it is in English.')).toEqual(['en-GB', 'en-GB']);
    expect(language('Det här är inte en lång text, och den är på svenska.')).toEqual(['sv-SE', 'sv-SE']);
    expect(language('Räven')).toEqual(['sv-SE', 'sv-SE']); // As the program speaks, when there is nothing to go by.
  });
  it('tables and pictures can be moved, and stay whole', () => {
    const doc = readDocx(open('js'));
    const at = doc.text.split('\n').indexOf(OBJECT);
    expect(at).toBeGreaterThan(0);
    expect(xml(writeDocx(doc))).toMatch(/<\/w:p><w:tbl>/);
  });
  it('scrambles typefaces the way Word does', () => {
    const data = Uint8Array.from({ length: 40 }, (_, i) => i);
    const guid = '00112233-4455-6677-8899-AABBCCDDEEFF';
    expect(obfuscate(obfuscate(data, guid), guid)).toEqual(data);
    expect(obfuscate(data, guid)[0]).toBe(0xff);
    expect(obfuscate(data, guid)[32]).toBe(32);
  });
});

describe('files that are not what they seem', () => {
  it('says so in plain words', () => {
    expect(() => readDocx(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]))).toThrow(/lösenord/);
    expect(() => readDocx(new Uint8Array([1, 2, 3]))).toThrow(/heter som en Word-fil/);
  });
});

describe('notes', () => {
  const says = (text: string, spans: Span[] = []) => ({ text, lines: text.split('\n').map(() => BODY), spans, objects: {} });
  /** Puts something that stands in the text as one character at a place in it. */
  const put = (doc: RichDocument, at: number, id: string, object: DocObject): RichDocument => ({
    ...doc, text: doc.text.slice(0, at) + OBJECT + doc.text.slice(at),
    spans: [...doc.spans.map((s) => ({ ...s, from: s.from + (s.from >= at ? 1 : 0), to: s.to + (s.to > at || (s.mark === 'anchor' && s.to >= at) ? 1 : 0) })), { from: at, to: at + 1, mark: 'object' as const, value: id }].sort((a, b) => a.from - b.from),
    meta: { ...doc.meta, objects: { ...doc.meta.objects, [id]: object } },
  });
  const all = (doc: RichDocument) => noteMarks(doc.spans, doc.meta.objects).map(({ value }) => noteText(doc.meta, doc.meta.objects[value]));
  const plainDoc = (text: string): RichDocument => ({ text, lines: text.split('\n').map(() => BODY), spans: [], meta: newMeta('ET Book', 'indent') });

  it('are real ones, in a document that has never had any', () => {
    const link = 'https://claesmagnusberg.se';
    const one = put(plainDoc('Räven hade en hatt.\nDen var för liten.'), 19, 'a', newNote(says('Köpt på auktion.\nSe hans blogg.', [{ from: 0, to: 4, mark: 'italic', value: '' }, { from: 21, to: 30, mark: 'link', value: link }])));
    const doc = put(one, one.text.length, 'b', newNote(says('Ett nummer.')));
    const file = writeDocx(doc);
    const notes = xml(file, 'word/footnotes.xml');
    expect(notes).toMatch(/w:type="separator" w:id="-1"/);
    expect(notes).toMatch(/<w:footnote w:id="1"><w:p><w:pPr><w:pStyle w:val="FootnoteText"\/><\/w:pPr><w:r><w:rPr><w:rStyle w:val="FootnoteReference"\/><\/w:rPr><w:footnoteRef\/><\/w:r>/);
    expect(xml(file, 'word/_rels/footnotes.xml.rels')).toContain(`Target="${link}"`);
    expect(xml(file, '[Content_Types].xml')).toContain('PartName="/word/footnotes.xml"');
    expect(xml(file, 'word/_rels/document.xml.rels')).toContain('Target="footnotes.xml"');
    expect(xml(file, 'word/settings.xml')).toContain('<w:footnotePr>');
    expect(xml(file, 'word/styles.xml')).toMatch(/w:styleId="FootnoteText"/);
    const back = readDocx(file);
    expect(back.text).toBe(doc.text);
    expect(all(back)).toEqual(['Köpt på auktion. Se hans blogg.', 'Ett nummer.']);
    const [first] = noteMarks(back.spans, back.meta.objects);
    expect(noteOf(back.meta, back.meta.objects[first.value])).toMatchObject({ text: 'Köpt på auktion.\nSe hans blogg.', spans: [{ from: 0, to: 4, mark: 'italic' }, { from: 21, to: 30, mark: 'link', value: link }] });
    // And once more, without anything having been changed.
    expect(xml(writeDocx(back), 'word/footnotes.xml')).toBe(notes);
  });
  it.each(['pandoc', 'libre'])('can be changed, added and taken away in a file from another program (%s)', (name) => {
    const doc = readDocx(open(name));
    const marks = noteMarks(doc.spans, doc.meta.objects);
    const before = xml(open(name), 'word/footnotes.xml');
    expect(marks.length).toBeGreaterThan(0);
    const [{ value: id }] = marks;
    const object = doc.meta.objects[id];
    const was = noteOf(doc.meta, object);
    const changed: RichDocument = { ...doc, meta: { ...doc.meta, objects: { ...doc.meta.objects, [id]: { ...object, note: { ...was, text: `Ny. ${was.text}`, spans: was.spans.map((s) => ({ ...s, from: s.from + 4, to: s.to + 4 })) } } } } };
    const file = writeDocx(changed);
    expect(all(readDocx(file))[0]).toBe(`Ny. ${noteText(doc.meta, object)}`);
    // The number in front of it, and the style of its paragraph, are those that were there.
    const lead = /<w:footnote [^>]*w:id="(?:[1-9]\d*)"[^>]*>(?:(?!<w:t\b).)*/s.exec(before)![0].replace(/\s+/g, '');
    expect(xml(file, 'word/footnotes.xml').replace(/\s+/g, '')).toContain(lead.replace(/<w:r>(?:<w:rPr>(?:(?!<\/w:rPr>).)*<\/w:rPr>)?$/s, ''));
    // One more, before the others.
    const more = writeDocx(put(doc, 1, 'ny', newNote(says('Tillagd.'))));
    expect(all(readDocx(more))).toEqual(['Tillagd.', ...all(doc)]);
    // Gone from the text is gone from the file.
    const at = marks[0].from;
    const less = writeDocx({ ...doc, text: doc.text.slice(0, at) + doc.text.slice(at + 1), spans: doc.spans.filter((s) => s !== marks[0]).map((s) => ({ ...s, from: s.from - (s.from > at ? 1 : 0), to: s.to - (s.to > at ? 1 : 0) })) });
    expect(all(readDocx(less))).toEqual(all(doc).slice(1));
    expect(xml(less, 'word/footnotes.xml')).not.toContain(was.text.slice(0, 12));
    expect(xml(less, 'word/footnotes.xml')).toContain('eparator"');
  });
  it('has a note of its own for each mark, also when one of them is a copy', () => {
    const doc = readDocx(open('pandoc'));
    const [mark] = noteMarks(doc.spans, doc.meta.objects);
    const copy = put(doc, 0, mark.value, doc.meta.objects[mark.value]);
    const back = readDocx(writeDocx(copy));
    expect(all(back)).toEqual([all(doc)[0], ...all(doc)]);
    expect(new Set([...xml(writeDocx(copy)).matchAll(/footnoteReference w:id="(\d+)"/g)].map((m) => m[1])).size).toBe(all(doc).length + 1);
  });
  it('are endnotes where the others are endnotes', () => {
    const file = writeDocx(put(plainDoc('Slut.'), 5, 'a', newNote(says('I slutet.'), 'endnote')));
    expect(xml(file, 'word/endnotes.xml')).toContain('EndnoteText');
    const back = readDocx(file);
    expect([...noteNumbers(back.spans, back.meta.objects).values()]).toEqual(['i']);
    expect(all(back)).toEqual(['I slutet.']);
  });
});
