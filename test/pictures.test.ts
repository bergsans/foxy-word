import { history, undo } from '@codemirror/commands';
import { EditorState, type Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { vim } from '@replit/codemirror-vim';
import { describe, expect, it } from 'vitest';
import { newMeta, type DocMeta, type DocObject, type RichDocument } from '../src/shared/document';
import { BODY, OBJECT, type Para } from '../src/shared/rich';
import { align } from '../src/renderer/editor/align';
import { clipOf, inNote, put } from '../src/renderer/editor/clipboard';
import { latexMode } from '../src/renderer/editor/latex';
import { markdownMode, seePicture } from '../src/renderer/editor/markdown';
import { insertPictures, onPicture, pictureAt, resizePicture, type Putting } from '../src/renderer/editor/pictures';
import { metaField, richField, richText } from '../src/renderer/editor/richtext';
import { aboutText, countWords, formed, suggestName } from '../src/renderer/document';
import { asForm, asMarkdown, clipFrom, forOthers, isLines, pictureIn } from '../src/renderer/formats/clip';
import { readDocx, readParts } from '../src/renderer/formats/docx-read';
import { writeDocx, writeParts } from '../src/renderer/formats/docx-write';
import { fromHtml, sizedTo, toHtml } from '../src/renderer/formats/html';
import { latexToMarkdown } from '../src/renderer/formats/latex-read';
import { documentToLatex } from '../src/renderer/formats/latex-write';
import { fromMarkdown, toMarkdown } from '../src/renderer/formats/markdown';
import { endingOf, fitting, grounded, isPicture, LINE, lineWidth, measure, pictureData, resized, samePictures, typeOf, wayUp } from '../src/renderer/formats/pictures';
import { rtfToParts } from '../src/renderer/formats/rtf-read';
import { writeRtf } from '../src/renderer/formats/rtf-write';
import { defaults } from '../src/shared/options';
import { cut } from '../src/shared/rich';

// ---------------------------------------------------------------- pictures with nothing in them but what they say about themselves

const u32 = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u16 = (n: number) => [(n >>> 8) & 255, n & 255];
const letters = (text: string) => [...text].map((letter) => letter.charCodeAt(0));
/** `dots` to an inch. */
function png(width: number, height: number, dots?: number): Uint8Array {
  const chunk = (name: string, data: number[]) => [...u32(data.length), ...letters(name), ...data, 0, 0, 0, 0];
  const metre = Math.round((dots ?? 0) / 0.0254);
  return Uint8Array.from([0x89, ...letters('PNG\r\n\x1a\n'), ...chunk('IHDR', [...u32(width), ...u32(height), 8, 2, 0, 0, 0]), ...(dots ? chunk('pHYs', [...u32(metre), ...u32(metre), 1]) : []), ...chunk('IEND', [])]);
}
function jpeg(width: number, height: number, { dots, way }: { dots?: number; way?: number } = {}): Uint8Array {
  const part = (marker: number, data: number[]) => [0xff, marker, ...u16(data.length + 2), ...data];
  const exif = [...letters('Exif'), 0, 0, ...letters('MM'), 0, 42, ...u32(8), 0, 1, ...u16(0x0112), 0, 3, ...u32(1), ...u16(way ?? 1), 0, 0, ...u32(0)];
  return Uint8Array.from([0xff, 0xd8, ...(dots ? part(0xe0, [...letters('JFIF'), 0, 1, 1, 1, ...u16(dots), ...u16(dots), 0, 0]) : []), ...(way ? part(0xe1, exif) : []), ...part(0xc0, [8, ...u16(height), ...u16(width), 3]), 0xff, 0xd9]);
}
const gif = (width: number, height: number) => Uint8Array.from([...letters('GIF89a'), width & 255, width >> 8, height & 255, height >> 8, 0, 0, 0]);
const base64 = (data: Uint8Array) => btoa(String.fromCharCode(...data));

const HAT = png(640, 320); // 480 × 240 points, which is wider than the lines.
const FEATHER = png(200, 100); // 150 × 75.
const shelf = (address: string) => ({ 'hat.png': { data: HAT, width: 480, height: 240 }, 'feather.png': { data: FEATHER, width: 150, height: 75 } })[address];

const meta = newMeta('ET Book', 'indent');
const image = (data: Uint8Array, more: Partial<DocObject> = {}): DocObject => {
  const { width, height } = fitting(measure(data)!, LINE);
  return { kind: 'image', xml: '', data, label: 'A hat', width, height, ...more };
};
/** Every `*` is a picture. */
function document(text: string, pictures: DocObject[] = [], lines: Para[] = text.split('\n').map((line) => (line === '*' ? { ...BODY, first: false } : BODY))): RichDocument {
  const at = [...text.matchAll(/\*/g)].map(({ index }) => index);
  return {
    text: text.replaceAll('*', OBJECT), lines, spans: at.map((from, i) => ({ from, to: from + 1, mark: 'object', value: `p${i}` })),
    meta: { ...meta, objects: Object.fromEntries(at.map((_, i) => [`p${i}`, pictures[i] ?? image(HAT)])) },
  };
}
/** The same picture, however it is kept. */
const pictures = ({ spans, meta: { objects, ...rest } }: RichDocument) => spans.filter(({ mark }) => mark === 'object').map(({ value }) => ({ ...objects[value], data: pictureData({ ...rest }, objects[value]) }));
const shown = (text: string) => text.replaceAll(OBJECT, '*');

describe('what a picture says about itself', () => {
  it('is what kind it is', () => {
    expect([HAT, jpeg(9, 9), gif(9, 9)].map(typeOf)).toEqual(['image/png', 'image/jpeg', 'image/gif']);
    expect(typeOf(new TextEncoder().encode('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBe('image/svg+xml');
    expect(typeOf(Uint8Array.from([...letters('RIFF'), 1, 2, 3, 4, ...letters('WEBPVP8 ')]))).toBe('image/webp');
    expect(typeOf(new TextEncoder().encode('A fox.'))).toBeUndefined();
    expect([HAT, jpeg(9, 9)].map(endingOf)).toEqual(['png', 'jpg']);
    expect(['hat.PNG', 'a/b/hat.jpeg', 'hat.svg', 'hat.heic'].every(isPicture)).toBe(true);
    expect(['hat.md', 'png', 'hat.png.txt'].some(isPicture)).toBe(false);
  });
  it('is how large it is on paper', () => {
    expect(measure(png(960, 480))).toEqual({ width: 720, height: 360, turned: false });
    // A picture of a screen with small dots says so itself.
    expect(measure(png(1440, 720, 144))!.width).toBeCloseTo(720, 0);
    expect(measure(jpeg(3000, 1500, { dots: 300 }))).toEqual({ width: 720, height: 360, turned: false });
    expect(measure(gif(96, 48))).toEqual({ width: 72, height: 36, turned: false });
    // One dot to an inch is what some programs write when they do not know.
    expect(measure(jpeg(96, 48, { dots: 1 }))!.width).toBe(72);
  });
  it('is which way up it was taken', () => {
    expect(wayUp(jpeg(400, 300))).toBe(1);
    expect(wayUp(jpeg(400, 300, { way: 6 }))).toBe(6);
    expect(measure(jpeg(400, 300, { way: 6 }))).toEqual({ width: 225, height: 300, turned: true });
    expect(measure(jpeg(400, 300, { way: 3 }))).toEqual({ width: 300, height: 225, turned: false });
  });
  it('is nothing, when it is broken', () => {
    expect(measure(HAT.subarray(0, 18))).toBeUndefined();
    expect(measure(jpeg(400, 300).subarray(0, 8))).toBeUndefined();
    expect(measure(Uint8Array.from([]))).toBeUndefined();
  });
});

describe('the size of a picture', () => {
  it('goes by the width of the lines', () => {
    const page = (inside: string) => ({ parts: { 'word/document.xml': new TextEncoder().encode(`<w:document><w:body><w:p/><w:sectPr>${inside}</w:sectPr></w:body></w:document>`), '_rels/.rels': new TextEncoder().encode('<Relationships><Relationship Id="r" Type="x/officeDocument" Target="word/document.xml"/></Relationships>') } });
    expect(lineWidth({})).toBe(LINE);
    expect(lineWidth(page('<w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:left="1440" w:right="1440"/>'))).toBe(468);
    expect(lineWidth(page('<w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:left="1440" w:right="1440"/><w:cols w:num="2" w:space="720"/>'))).toBe(216);
    expect(fitting({ width: 906, height: 453 }, LINE)).toEqual({ width: LINE, height: LINE / 2 });
    expect(fitting({ width: 100, height: 50 }, LINE)).toEqual({ width: 100, height: 50 });
  });
  it('can be said in many ways', () => {
    const size = { width: 480, height: 240 };
    expect(sizedTo(size, '200')).toEqual({ width: 150, height: 75 });
    expect(sizedTo(size, '200px').width).toBe(150);
    expect(sizedTo(size, '50%').width).toBeCloseTo(LINE / 2);
    expect(sizedTo(size, '10cm').width).toBeCloseTo(283.5);
    expect(sizedTo(size, 'auto')).toEqual(size);
    expect(sizedTo(size, undefined)).toEqual(size);
  });
  it('stays the same shape', () => {
    expect(resized(image(HAT), 100)).toMatchObject({ width: 100, height: 50 });
    const [{ xml, width, height }] = pictures(readDocx(writeDocx(document('*'))));
    const smaller = resized({ kind: 'image', xml, width, height }, 100)!;
    expect(smaller.xml.match(/c[xy]="\d+"/g)).toEqual(['cx="1270000"', 'cy="635000"', 'cx="1270000"', 'cy="635000"']);
    expect(resized({ kind: 'image', xml: '<w:pict/>', width: 9, height: 9 }, 100)).toBeUndefined();
  });
});

describe('pictures in a Word file', () => {
  it('go in and come out as they were', () => {
    const text = document('Here is one:\n*\nand here * is another.', [image(HAT), image(FEATHER, { label: 'A feather' })]);
    const parts = writeParts(text);
    expect(Object.keys(parts).filter((path) => path.includes('media'))).toEqual(['word/media/picture1.png', 'word/media/picture2.png']);
    const back = readDocx(writeDocx(text));
    expect(shown(back.text)).toBe('Here is one:\n*\nand here * is another.');
    expect(pictures(back)).toMatchObject([{ kind: 'image', label: 'A hat', width: LINE, data: HAT }, { kind: 'image', label: 'A feather', width: 150, height: 75, data: FEATHER }]);
    // And nothing happens to them the next time either.
    expect(pictures(readDocx(writeDocx(back)))).toMatchObject(pictures(back).map(({ width, data }) => ({ width, data })));
  });
  it('are there once, however often they are seen', () => {
    const parts = writeParts(document('*\n*\n*', [image(HAT), image(HAT, { width: 90, height: 45 }), image(jpeg(9, 9))]));
    expect(Object.keys(parts).filter((path) => path.includes('media')).sort()).toEqual(['word/media/picture1.jpeg', 'word/media/picture1.png']);
    const types = new TextDecoder().decode(parts['[Content_Types].xml']);
    expect(types).toContain('Extension="png" ContentType="image/png"');
    expect(types).toContain('Extension="jpeg" ContentType="image/jpeg"');
    expect(new TextDecoder().decode(parts['word/document.xml']).match(/<wp:docPr id="\d+"/g)).toEqual(['<wp:docPr id="1"', '<wp:docPr id="2"', '<wp:docPr id="3"']);
  });
  it('leave it when nobody can see them any more', () => {
    const back = readDocx(writeDocx(document('One.\n*\n*', [image(HAT), image(FEATHER)])));
    const [, gone] = back.spans;
    const parts = writeParts({ ...back, text: back.text.slice(0, gone.from - 1), lines: back.lines.slice(0, 2), spans: back.spans.slice(0, 1) });
    expect(Object.keys(parts).filter((path) => path.includes('media'))).toEqual(['word/media/picture1.png']);
    expect(new TextDecoder().decode(parts['word/_rels/document.xml.rels'])).not.toContain('picture2');
  });
  it('get a name that nobody else has', () => {
    const back = readDocx(writeDocx(document('*')));
    const more: RichDocument = { ...back, text: `${back.text}\n${OBJECT}`, lines: [...back.lines, BODY], spans: [...back.spans, { from: 2, to: 3, mark: 'object', value: 'new' }], meta: { ...back.meta, objects: { ...back.meta.objects, new: image(FEATHER) } } };
    expect(pictures(readDocx(writeDocx(more))).map(({ data }) => data)).toEqual([HAT, FEATHER]);
  });
  it('are in the older kinds as well', () => {
    const { bytes, lost } = writeRtf(writeParts(document('A hat:\n*', [image(FEATHER)], [BODY, { ...BODY, align: 'center' }])));
    expect([...lost]).toEqual([]);
    const back = readParts(rtfToParts(bytes, new Set()));
    expect(back.lines[1].align).toBe('center');
    expect(pictures(back)).toMatchObject([{ width: 150, height: 75, data: FEATHER }]);
  });
  it('that float beside the text can stand in it', () => {
    const [{ xml }] = pictures(readDocx(writeDocx(document('*'))));
    const floating = xml.replace('<wp:inline', '<wp:anchor behindDoc="0"').replace('</wp:inline>', '</wp:anchor>').replace('<wp:extent', '<wp:positionH relativeFrom="column"><wp:align>right</wp:align></wp:positionH><wp:extent').replace('<wp:docPr', '<wp:wrapSquare wrapText="bothSides"/><wp:docPr');
    const still = grounded({ kind: 'image', xml: floating, width: LINE, height: 226 })!;
    expect(still.xml).toBe(xml);
    expect(grounded({ kind: 'image', xml })).toBeUndefined();
  });
});

describe('pictures between the formats', () => {
  it('from Markdown', () => {
    const { text, lines, ...rest } = fromMarkdown('A hat:\n\n![A \\[new\\] hat](hat.png "With a feather")\n\nand ![a feather](feather.png) in it.\n\n<img src="hat.png" alt="small" width="200">\n', meta, shelf);
    expect(shown(text)).toBe('A hat:\n*\nand * in it.\n*');
    expect(lines.map(({ first }) => first)).toEqual([undefined, false, undefined, false]);
    expect(pictures({ text, lines, ...rest })).toMatchObject([{ label: 'A [new] hat', address: 'hat.png', width: LINE, data: HAT }, { label: 'a feather', width: 150, data: FEATHER }, { label: 'small', width: 150, height: 75, data: HAT }]);
  });
  it('those that cannot be found are links', () => {
    const { text, spans } = fromMarkdown('See ![the hat](gone.png), ![](gone.png) and <img src="gone.png" alt="this">.', meta, shelf);
    expect(text).toBe('See the hat, Bild and this.');
    expect(spans.map(({ mark, value }) => [mark, value])).toEqual([['link', 'gone.png'], ['link', 'gone.png'], ['link', 'gone.png']]);
    expect(fromMarkdown('![the hat](hat.png)', meta).text).toBe('the hat');
  });
  it('with a name that is somewhere else in the text', () => {
    expect(pictures(fromMarkdown('![A hat][it]\n\n[it]: hat.png\n', meta, shelf))).toMatchObject([{ data: HAT }]);
  });
  it('not in a table or a note, where there is no room for them', () => {
    const { meta: { objects }, text } = fromMarkdown('| A | B |\n|---|---|\n| ![hat](hat.png) | x |\n\nA fox.[^1]\n\n[^1]: ![hat](hat.png)\n', meta, shelf);
    expect(shown(text)).toBe('*\nA fox.*');
    expect(Object.values(objects).map(({ kind, rows }) => rows ?? kind)).toEqual([[['A', 'B'], ['hat', 'x']], 'note']);
  });
  it('to Markdown, with their size when somebody has decided it', () => {
    const at = (_: DocObject, id: string) => `the pictures/${id}.png`;
    expect(toMarkdown(document('One.\n*\nTwo.'), at).text).toBe('One.\n\n![A hat](<the pictures/p0.png>)\n\nTwo.\n');
    const half = document('*\n*', [image(HAT, { width: LINE / 2, height: 113 }), image(HAT, { width: 30, height: 15, label: 'a "hat"' })]);
    expect(toMarkdown(half, at).text).toBe('<img src="the%20pictures/p0.png" alt="A hat" width="50%">\n\n<img src="the%20pictures/p1.png" alt="a &quot;hat&quot;" width="40">\n');
    expect(toMarkdown(document('*', [image(HAT, { label: 'one [of] two' })]), () => 'hat.png').text).toBe('![one \\[of\\] two](hat.png)\n');
    expect(toMarkdown(document('*'))).toEqual({ text: 'A hat\n', lost: ['bilder'] });
  });
  it('to Markdown and back', () => {
    const middle = document('One.\n*\nTwo.', [image(HAT, { width: LINE / 2, height: 113.25 })], [BODY, { ...BODY, align: 'center', first: false }, BODY]);
    const { text } = toMarkdown(middle, () => 'hat.png');
    expect(text).toBe('One.\n\n<div align="center">\n\n<img src="hat.png" alt="A hat" width="50%">\n\n</div>\n\nTwo.\n');
    const back = fromMarkdown(text, meta, shelf);
    expect(back.lines[1]).toMatchObject({ align: 'center' });
    expect(pictures(back)[0].width).toBeCloseTo(LINE / 2);
  });
  it('to LaTeX', () => {
    const { latex, pictures: files } = documentToLatex(document('One.\n*\n*\n*', [image(HAT), image(FEATHER), image(HAT)], [BODY, { ...BODY, first: false }, { ...BODY, align: 'center' }, { ...BODY, align: 'right' }]), { folder: 'hats' });
    expect(latex).toMatch(/\\usepackage\{[^}]*\bgraphicx\b/);
    expect(latex).toContain('\\noindent \\includegraphics[width=1.00\\linewidth]{hats/1.png}');
    expect(latex).toContain('\\begin{center}\n\\includegraphics[width=0.33\\linewidth]{hats/2.png}\n\\end{center}');
    expect(latex).toContain('\\begin{flushright}\n\\includegraphics[width=1.00\\linewidth]{hats/1.png}\n\\end{flushright}');
    expect(files.map(({ name, bytes }) => [name, bytes])).toEqual([['1.png', HAT], ['2.png', FEATHER]]);
  });
  it('from LaTeX', () => {
    expect(latexToMarkdown('\\begin{document}\n\\includegraphics{hat.png}\n\n\\includegraphics[width=\\linewidth]{hat.png}\n\n\\includegraphics[height=2cm,width=0.5\\textwidth]{my hat.png}\n\n\\includegraphics[width=5cm]{hat}\n\\end{document}', (address) => (address === 'hat' ? 'hat.png' : address)))
      .toBe('![](hat.png)\n\n![](hat.png)\n\n<img src="my%20hat.png" alt="" width="50%">\n\n<img src="hat.png" alt="" width="189">\n');
  });
  it('a text gets them from where they are', async () => {
    const asked: string[][] = [];
    const gather = async (addresses: Iterable<string>) => {
      asked.push([...addresses]);
      return shelf;
    };
    const markdown = EditorState.create({ doc: '![A hat](hat.png) and ![](hat.png) and <img src="feather.png">', extensions: markdownMode(true) });
    expect(pictures(await formed(markdown, defaults(), gather)).map(({ data }) => data)).toEqual([HAT, HAT, FEATHER]);
    const latex = EditorState.create({ doc: '\\begin{document}\n\\includegraphics[width=0.5\\linewidth]{hat.png}\n\\end{document}', extensions: latexMode() });
    expect(pictures(await formed(latex, defaults(), gather))[0].width).toBeCloseTo(LINE / 2, 0);
    expect(asked).toEqual([['hat.png', 'feather.png'], ['hat.png']]);
  });
});

describe('pictures from other programs', () => {
  const inside = `data:image/png;base64,${base64(FEATHER)}`;
  it('come with the text around them', () => {
    const { text, spans, objects } = fromHtml(`<p>A <b>hat</b>:</p><p><img src="${inside}" alt="A feather" style="width: 100px"></p><p>That was it.</p>`);
    expect(shown(text)).toBe('A hat:\n*\nThat was it.');
    const [{ value }] = spans.filter(({ mark }) => mark === 'object');
    expect(objects[value]).toMatchObject({ kind: 'image', label: 'A feather', width: 75, height: 37.5, data: FEATHER });
    expect(objects[value].address).toBeUndefined();
  });
  it('on the web they are only mentioned', () => {
    const clip = clipFrom({ text: 'A hat', html: '<p>A hat</p><p><img src="https://example.org/hat.jpg" alt="The hat"></p><p>See?</p>' });
    expect(asMarkdown(clip, { before: '', after: '' })).toBe('A hat\n\n![The hat](https://example.org/hat.jpg)\n\nSee?');
    // There is no way to fetch it, so a document goes without.
    expect(asForm(clip)!.text).toBe('A hat\n\nSee?');
  });
  it('small signs are not worth it, and some of them are letters', () => {
    expect(fromHtml('<p>Yes <img src="https://example.org/1f98a.png" alt="🦊" width="16"> and <img src="https://example.org/icon.png" width="16">no.</p>').text).toBe('Yes 🦊 and no.');
    expect(fromHtml('<p><img src="tracking.gif" width="1">Hats</p>').text).toBe('Hats');
  });
  it('by themselves they are pictures', () => {
    const clip = clipFrom({ text: '', html: '<img src="https://example.org/hat.jpg">', picture: HAT });
    expect(pictureIn(clip)).toBe(HAT);
    expect(forOthers(clip)).toEqual({ text: '', picture: HAT });
    expect(clipFrom({ text: 'A hat', picture: HAT }).picture).toBeUndefined();
  });
  it('and from here they go with what they show', () => {
    const html = toHtml({ text: OBJECT, lines: [BODY], spans: [{ from: 0, to: 1, mark: 'object', value: 'p' }] }, { ...meta, objects: { p: { ...image(FEATHER), src: inside } } });
    expect(Object.values(fromHtml(html).objects)).toMatchObject([{ width: 150, height: 75, data: FEATHER, label: 'A hat' }]);
  });
});

// ---------------------------------------------------------------- in the editor

const putting = (data = HAT, more: Partial<Putting> = {}): Putting => ({ data, label: 'hat', address: 'hat.png', width: measure(data)!.width, height: measure(data)!.height, ...more });
/** `|` is where somebody is. Without Vim, one is always writing. */
function open(source: string, extensions: Extension, writing = false): EditorView {
  const at = source.indexOf('|');
  return new EditorView({ state: EditorState.create({ doc: source.replace('|', ''), selection: { anchor: Math.max(0, at) }, extensions: [writing ? [] : vim(), history(), extensions] }) });
}
const rich = (source: string, lines: Para[] = source.split('\n').map(() => BODY), objects: DocMeta['objects'] = {}, writing = false): EditorView => {
  const text = source.replace('|', '');
  return open(source, richText({ lines, spans: [...text.matchAll(new RegExp(OBJECT, 'g'))].map(({ index }, i) => ({ from: index, to: index + 1, mark: 'object', value: Object.keys(objects)[i] })) }, { ...meta, objects }), writing);
};
const see = seePicture.of((address) => { const found = shelf(address); return found && { ...found, src: address }; });
const text = (view: EditorView): string => {
  const { doc, selection: { main } } = view.state;
  return shown(`${doc.sliceString(0, main.head)}|${doc.sliceString(main.head)}`);
};

describe('putting a picture into a Word document', () => {
  const put = (source: string, where?: { at: number; above?: boolean }, lines?: Para[]) => {
    const view = rich(source, lines);
    insertPictures(view, [putting()], where);
    return view;
  };
  it('gives it a line of its own', () => {
    const view = put('One.\nTw|o.\nThree.');
    expect(text(view)).toBe('One.\nTwo.\n|*\nThree.');
    const { lines } = view.state.field(richField);
    expect(lines.map(({ first }) => first)).toEqual([undefined, undefined, false, undefined]);
    expect(pictureAt(view.state)!.object).toMatchObject({ data: HAT, label: 'hat', width: LINE, height: LINE / 2 });
    undo(view);
    expect(view.state.doc.toString()).toBe('One.\nTwo.\nThree.');
  });
  it('takes an empty line, and stands the way that does', () => {
    const view = put('One.\n|\nThree.', undefined, [BODY, { ...BODY, align: 'center' }, BODY]);
    expect(text(view)).toBe('One.\n|*\nThree.');
    expect(view.state.field(richField).lines[1]).toMatchObject({ align: 'center' });
  });
  it('above or below a line, where somebody has dropped it', () => {
    expect(text(put('|One.\nTwo.', { at: 6, above: true }))).toBe('One.\n|*\nTwo.');
    expect(text(put('|One.\nTwo.', { at: 0, above: true }))).toBe('|*\nOne.\nTwo.');
    expect(text(put('|One.\nTwo.', { at: 6 }))).toBe('One.\nTwo.\n|*');
  });
  it('in a list it stands as far in as the text', () => {
    const view = put('One.|', undefined, [{ style: 'body', list: 'bullet', level: 0 }]);
    expect(view.state.field(richField).lines[1]).toEqual({ style: 'body', level: 1, first: false });
  });
  it('whoever was writing goes on below it', () => {
    const view = rich('One.|\nTwo.', undefined, undefined, true);
    insertPictures(view, [putting()]);
    expect(text(view)).toBe('One.\n*\n|\nTwo.');
    expect(view.state.field(richField).lines[2]).toEqual(BODY);
    const empty = rich('One.\n|\n', undefined, undefined, true);
    insertPictures(empty, [putting()]);
    expect(text(empty)).toBe('One.\n*\n|');
  });
  it('in place of something else, and that is one thing to take back', () => {
    const view = rich('One.\n|Two.\nThree.', [BODY, { ...BODY, align: 'center' }, BODY]);
    view.dispatch({ changes: { from: 5, to: 9 }, userEvent: 'delete.selection' });
    insertPictures(view, [putting()], undefined, true);
    expect(text(view)).toBe('One.\n|*\nThree.');
    expect(view.state.field(richField).lines[1]).toMatchObject({ align: 'center' });
    undo(view);
    expect(view.state.doc.toString()).toBe('One.\nTwo.\nThree.');
  });
  it('several of them come under each other', () => {
    const view = rich('One.|');
    insertPictures(view, [putting(), putting(FEATHER)]);
    expect(text(view)).toBe('One.\n*\n|*');
    expect(Object.values(view.state.field(metaField).objects).map(({ width }) => width)).toEqual([LINE, 150]);
  });
});

describe('putting a picture into a text', () => {
  const put = (source: string, extensions: Extension = markdownMode(true), where?: { at: number; above?: boolean }) => {
    const view = open(source, extensions);
    insertPictures(view, [putting()], where);
    return text(view);
  };
  it('there are empty lines around it in Markdown', () => {
    expect(put('One|.\n\nTwo.\n')).toBe('One.\n\n|![hat](hat.png)\n\nTwo.\n');
    expect(put('One.\n|\nTwo.\n')).toBe('One.\n\n|![hat](hat.png)\n\nTwo.\n');
    expect(put('|')).toBe('|![hat](hat.png)');
    expect(put('|One.\n\nTwo.\n', undefined, { at: 7, above: true })).toBe('One.\n\n|![hat](hat.png)\n\nTwo.\n');
  });
  it('whoever was writing goes on below it', () => {
    const view = open('One.|\n\nTwo.\n', markdownMode(true), true);
    insertPictures(view, [putting()]);
    expect(text(view)).toBe('One.\n\n![hat](hat.png)\n\n|\n\nTwo.\n');
  });
  it('nothing goes into the middle of a paragraph', () => {
    expect(put('One|\nis here.\n\nTwo.\n')).toBe('One\nis here.\n\n|![hat](hat.png)\n\nTwo.\n');
    expect(put('|One.\n\nTwo\nis here.\n', undefined, { at: 12, above: true })).toBe('One.\n\n|![hat](hat.png)\n\nTwo\nis here.\n');
  });
  it('an address can have anything in it', () => {
    const view = open('|', markdownMode(true));
    insertPictures(view, [putting(HAT, { address: 'räv & hatt (1).png', label: 'a [hat]' })]);
    expect(view.state.doc.toString()).toBe('![a \\[hat\\]](räv%20&%20hatt%20%281%29.png)');
  });
  it('LaTeX has to be told that there are pictures', () => {
    const source = '\\documentclass{article}\n\\begin{document}\nOne|.\n\\end{document}\n';
    const once = put(source, latexMode());
    expect(once).toBe('\\documentclass{article}\n\\usepackage{graphicx}\n\\begin{document}\nOne.\n\n|\\includegraphics[width=1.00\\linewidth]{hat.png}\n\\end{document}\n');
    expect(put(once, latexMode()).match(/graphicx/g)).toHaveLength(1);
    // Before the text begins there is no place for it.
    expect(put('\\documentclass{art|icle}\n\\usepackage{graphicx}\n\\begin{document}\nOne.\n\\end{document}\n', latexMode())).toBe('\\documentclass{article}\n\\usepackage{graphicx}\n\\begin{document}\n\n|\\includegraphics[width=1.00\\linewidth]{hat.png}\n\nOne.\n\\end{document}\n');
  });
});

describe('larger and smaller', () => {
  it('in a Word document', () => {
    const view = rich(`One.\n|${OBJECT}`, undefined, { p: image(HAT) });
    const width = () => view.state.field(metaField).objects.p.width! / LINE;
    expect(onPicture(view.state)).toBe(true);
    expect(resizePicture(view, 1)).toBe(100);
    expect(resizePicture(view, -1)).toBe(90);
    expect(resizePicture(view, -1)).toBe(80);
    expect(width()).toBeCloseTo(0.8);
    undo(view);
    expect(width()).toBeCloseTo(0.9);
    expect(resizePicture(view, { share: 45 })).toBe(45);
    expect(resizePicture(view, { share: 400 })).toBe(100);
    view.dispatch({ selection: { anchor: 0 } });
    expect(onPicture(view.state)).toBe(false);
    expect(resizePicture(view, 1)).toBeUndefined();
    expect(resizePicture(view, { share: 50 }, 'p')).toBe(50);
  });
  it('is something to save', () => {
    const view = rich(`|${OBJECT}`, undefined, { p: image(HAT) });
    const [before, spans] = [view.state.field(metaField), view.state.field(richField).spans];
    resizePicture(view, -1);
    expect(samePictures(spans, view.state.field(metaField), before)).toBe(false);
    resizePicture(view, 1);
    expect(samePictures(spans, view.state.field(metaField), before)).toBe(true);
  });
  it('in Markdown, which borrows the words from HTML', () => {
    const view = open('One.\n\n|![A "hat"](hat.png)\n', [markdownMode(true), see]);
    const line = () => view.state.doc.line(3).text;
    expect(resizePicture(view, -1)).toBe(90);
    expect(line()).toBe('<img src="hat.png" alt="A &quot;hat&quot;" width="90%">');
    expect(resizePicture(view, -1)).toBe(80);
    expect(line()).toBe('<img src="hat.png" alt="A &quot;hat&quot;" width="80%">');
    expect(resizePicture(view, { share: 100 })).toBe(100);
    expect(line()).toBe('![A "hat"](hat.png)');
    view.dispatch({ selection: { anchor: 0 } });
    expect(onPicture(view.state)).toBe(false);
  });
  it('what somebody else has written in the tag stays there', () => {
    const view = open('|<img class="wide" src=\'hat.png\' height="20" width=200 />', [markdownMode(true), see]);
    expect(resizePicture(view, 1)).toBe(40);
    expect(view.state.doc.toString()).toBe('<img class="wide" src=\'hat.png\' width="40%"/>');
  });
  it('in LaTeX', () => {
    const view = open('\\begin{document}\n|\\includegraphics[angle=90,height=2cm]{hat}\n\\end{document}', latexMode());
    expect(resizePicture(view, { share: 50 })).toBe(50);
    expect(view.state.doc.line(2).text).toBe('\\includegraphics[width=0.50\\linewidth,angle=90]{hat}');
    expect(resizePicture(view, 1)).toBe(60);
    expect(view.state.doc.line(2).text).toBe('\\includegraphics[width=0.60\\linewidth,angle=90]{hat}');
  });
});

describe('moving a picture about', () => {
  it('in the middle, like any other paragraph', () => {
    const view = rich(`One.\n|${OBJECT}`, [BODY, { ...BODY, first: false }], { p: image(HAT) });
    align(view, view.state.selection.ranges, 'center');
    expect(view.state.field(richField).lines[1]).toEqual({ style: 'body', first: false, align: 'center' });
  });
  it('has no place in a note', () => {
    const view = open('A |note.', [richText({ lines: [BODY], spans: [] }, { ...meta, objects: {} }), inNote.of(true)]);
    put(view, clipFrom({ text: 'A hat and a coat', html: `<p>A hat <img src="data:image/png;base64,${base64(FEATHER)}" alt="feather"> and a <b>coat</b></p>` }));
    expect(view.state.doc.toString()).not.toContain(OBJECT);
    expect(view.state.doc.toString()).toContain('coat');
  });
  it('a line with only a picture on it is still a line', () => {
    const view = rich(`One.\n${OBJECT}\nTwo.`, [BODY, { ...BODY, align: 'center' }, BODY], { p: image(FEATHER) });
    const clip = clipOf(view.state, cut(view.state.field(richField), view.state.doc, 5, 6), true);
    expect(isLines(clip)).toBe(true);
    expect(pictureIn(clip)).toBe(FEATHER);
    expect(forOthers(clip)).toEqual({ text: '\n', picture: FEATHER });
    expect(asForm(clip)).toMatchObject({ text: OBJECT, lines: [{ align: 'center' }] });
    // In Markdown it is where its file has been put.
    const [object] = Object.values(clip.form!.objects);
    object.address = 'hats/feather.png';
    expect(asMarkdown(clip, { before: 'One.', after: 'Two.', lines: true })).toBe('\n<div align="center">\n\n![A hat](hats/feather.png)\n\n</div>\n\n');
  });
});

describe('what is not read', () => {
  it('is not counted', () => {
    expect(countWords('A fox ![with a hat](<the hat.png>) and\n\n<div align="center">\n\n![a](b_(c).png "title") two <img src="hat.png" alt="more"> hats\n\n</div>')).toBe(5);
    expect(countWords('See [the hat](https://example.org/a_(b)) in x < y and y > z.')).toBe(9);
  });
  it('is not what a text is remembered by', () => {
    expect(aboutText('One.\n\nThe last line.\n\n<div align="center">\n\n![A hat](hat.png)\n\n</div>\n')).toEqual({ ending: 'The last line.', words: 4 });
    const name = (doc: string) => suggestName(EditorState.create({ doc, extensions: markdownMode(true) }));
    expect(name('![A hat](hat.png)\n\n# The fox\n')).toBe('The fox');
  });
});
