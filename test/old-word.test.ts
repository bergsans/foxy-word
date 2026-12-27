import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { docToParts } from '../src/renderer/formats/doc-read';
import { readDocx, readParts } from '../src/renderer/formats/docx-read';
import { writeDocx, writeParts } from '../src/renderer/formats/docx-write';
import { fromMarkdown, toMarkdown } from '../src/renderer/formats/markdown';
import { noteMarks, noteOf } from '../src/renderer/formats/notes';
import { rtfToParts } from '../src/renderer/formats/rtf-read';
import { escape, writeRtf } from '../src/renderer/formats/rtf-write';
import { table, type Lost } from '../src/renderer/formats/wordml';
import { kindFor, kindOf, newMeta, type RichDocument } from '../src/shared/document';

const file = (name: string) => new Uint8Array(readFileSync(`test/fixtures/${name}`));
const ascii = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
const rtf = (text: string, lost?: Set<Lost>) => readParts(rtfToParts(ascii(text), lost));
const throughRtf = (doc: RichDocument) => readParts(rtfToParts(writeRtf(writeParts(doc)).bytes));
const marked = (doc: RichDocument) => doc.spans.filter((s) => s.mark !== 'object' && s.mark !== 'anchor').map((s) => `${s.mark}${s.value && `=${s.value}`}:${doc.text.slice(s.from, s.to)}`);
const kinds = (doc: RichDocument) => doc.lines.map(({ style, list, align }) => [style, list, align].filter(Boolean).join(' '));

describe('files from Word 97–2003', () => {
  const doc = readParts(docToParts(file('old.doc')));
  const lines = doc.text.split('\n');
  it('has its text, paragraphs and looks', () => {
    expect(lines[0]).toBe('Räven och tangenten');
    expect(lines[1]).toBe('Någon hade stulit Esc-tangenten. Igen. Röd text');
    expect(lines[11]).toBe('Rad ett\u2028rad två');
    expect(kinds(doc)).toEqual(['h1', 'body', 'body center', 'body bullet', 'body bullet', 'body number', 'body number', 'block', 'body', 'block', 'h2', 'body', 'quote']);
    expect(marked(doc)).toEqual(['italic:stulit', 'bold:Igen.', 'color=c00000: Röd text', 'size=16: Röd text']);
    expect(doc.meta).toMatchObject({ font: 'Garamond', size: 12 });
  });
  it('has its tables, with lines only where there were lines', () => {
    const tables = Object.values(doc.meta.objects).filter((o) => o.kind === 'table');
    expect(tables.map((o) => o.rows)).toEqual([[['A', 'B'], ['C', 'D']], [['Utan', 'linjer']]]);
    expect(tables[0].xml).toContain('<w:top w:val="single"');
    expect(tables[1].xml).not.toContain('w:tcBorders');
  });
  it('can be saved as .docx and as .doc', () => {
    for (const again of [readDocx(writeDocx(doc)), throughRtf(doc)]) {
      expect(again.text).toBe(doc.text);
      expect(kinds(again)).toEqual(kinds(doc));
      expect(marked(again)).toEqual(marked(doc));
      expect(again.meta).toMatchObject({ font: 'Garamond', size: 12 });
    }
  });
  it('is never believed when it is damaged', () => {
    const whole = file('old.doc');
    for (let i = 0; i < 300; i++) {
      const broken = whole.slice(0, i % 3 ? whole.length : Math.floor((whole.length * i) / 300));
      for (let n = 0; n < 6; n++) broken[(i * 7919 + n * 104729) % Math.max(1, broken.length)] ^= 0xff >> n % 8;
      try {
        readParts(docToParts(broken));
      } catch (error) {
        expect(error).toBeInstanceOf(Error);
      }
    }
  });
});

describe('RTF, which is what a new .doc holds', () => {
  it.each(['pandoc', 'js', 'libre'])('keeps what matters in a file from %s', (name) => {
    const doc = readDocx(file(`${name}.docx`));
    const again = throughRtf(doc);
    // A table of contents is one thing in a .docx, and here it is the text that it is made of.
    const after = again.text.split('\n');
    const wanted = doc.text.split('\n').filter((line) => /\p{L}{3}/u.test(line) && !/matematik/.test(line));
    expect(after.filter((line) => wanted.includes(line))).toEqual(wanted);
    expect(kinds(again).slice(-10)).toEqual(kinds(doc).slice(-10));
    // What the style of a heading says already is not said again.
    const looks = (d: RichDocument) => marked(d).filter((m) => /^(bold|italic|link|strike)/.test(m) && !/Inledning/.test(m));
    expect(looks(again)).toEqual(expect.arrayContaining(looks(doc)));
    const objects = (d: RichDocument, kind: string) => Object.values(d.meta.objects).filter((o) => o.kind === kind).length;
    for (const kind of ['table', 'note', 'image']) expect(objects(again, kind), kind).toBe(objects(doc, kind));
    // And once more changes nothing.
    expect(throughRtf(again).text).toBe(again.text);
  });
  it('has the same notes, paragraph for paragraph', () => {
    const doc = fromMarkdown('En hatt.[^1] En pipa.[^2]\n\n[^1]: Köpt på *auktion*.\n\n    Av en ekorre.\n\n[^2]: Ärvd.\n', newMeta('ET Book', 'indent'));
    const said = (it: RichDocument) => noteMarks(it.spans, it.meta.objects).map(({ value }) => noteOf(it.meta, it.meta.objects[value]).text);
    expect(said(doc)).toEqual(['Köpt på auktion.\nAv en ekorre.', 'Ärvd.']);
    expect(said(throughRtf(doc))).toEqual(said(doc));
    expect(toMarkdown(throughRtf(doc)).text).toBe(toMarkdown(doc).text);
  });
  it('writes every character as ASCII', () => {
    expect(escape('Räv {1} \\ – 🦊\u00a0')).toBe("R\\'e4v \\{1\\} \\\\ \\u8211? \\u-10178?\\u-8822?\\~");
    const { bytes } = writeRtf(writeParts({ text: 'Å – 漢字 🦊', lines: [{ style: 'body' }], spans: [], meta: newMeta('EB Garamond', 'indent') }));
    expect(bytes.every((byte) => byte < 0x80)).toBe(true);
    expect(readParts(rtfToParts(bytes)).text).toBe('Å – 漢字 🦊');
  });
  it('comes back as it was, but with a line for every empty row', () => {
    const doc: RichDocument = { text: 'A hat\u2028\u2028A fox wore it.\n\nThe badger did not.', lines: Array(3).fill({ style: 'body' }), spans: [], meta: newMeta('EB Garamond', 'indent') };
    expect(throughRtf(doc).text.split('\n')).toEqual(['A hat', '', 'A fox wore it.', '', 'The badger did not.']);
    // No paragraph here comes right after another, so nothing in the text says if they are indented.
    expect(throughRtf(doc).meta).toMatchObject({ paragraphs: 'indent', gap: 0 });
    expect(throughRtf({ ...doc, meta: newMeta('EB Garamond', 'space') }).meta).toMatchObject({ paragraphs: 'space', gap: 8 });
    expect(rtf('{\\rtf1 A hat\\line\\line A fox wore it.\\par\\par The badger did not.}')).toMatchObject({ text: 'A hat\n\nA fox wore it.\n\nThe badger did not.', meta: { paragraphs: 'indent' } });
  });
  it('says what it cannot carry', () => {
    expect([...writeRtf(writeParts(readDocx(file('libre.docx')))).lost]).not.toContain('objects');
    const lost = new Set<Lost>();
    rtf('{\\rtf1 Hej{\\*\\annotation Nej!} du}', lost);
    expect([...lost]).toEqual(['comments']);
  });
});

describe('RTF from other programs', () => {
  it('from TextEdit on a Mac', () => {
    const doc = rtf(String.raw`{\rtf1\ansi\ansicpg1252\cocoartf2822
\cocoatextscaling0\cocoaplatform0{\fonttbl\f0\fswiss\fcharset0 Helvetica;\f1\fswiss\fcharset0 Helvetica-Bold;}
{\colortbl;\red255\green255\blue255;}
{\*\expandedcolortbl;;}
{\*\listtable{\list\listtemplateid1\listhybrid{\listlevel\levelnfc23\levelnfcn23\leveljc0\leveljcn0\levelfollow0\levelstartat1\levelspace360\levelindent0{\*\levelmarker \{disc\}}{\leveltext\leveltemplateid1\'01\uc0\u8226 ;}{\levelnumbers;}\fi-360\li720\lin720 }{\listname ;}\listid1}}
{\*\listoverridetable{\listoverride\listid1\listoverridecount0\ls1}}
\paperw11900\paperh16840\margl1440\margr1440\vieww11520\viewh8400\viewkind0
\pard\tx720\pardirnatural\partightenfactor0

\f0\fs24 \cf0 R\'e4ven 
\f1\b log
\f0\b0 .\
\pard\tx220\tx720\li720\fi-720\pardirnatural\partightenfactor0
\ls1\ilvl0\cf0 {\listtext	\uc0\u8226 	}Hatt\
{\listtext	\uc0\u8226 	}Pipa\
}`);
    expect(doc.text).toBe('Räven log.\nHatt\nPipa');
    expect(kinds(doc)).toEqual(['body', 'body bullet', 'body bullet']);
    expect(marked(doc).filter((m) => m.startsWith('bold'))).toEqual(['bold:log']);
    expect(doc.meta).toMatchObject({ font: 'Helvetica', size: 12 });
  });
  it('in other alphabets', () => {
    expect(rtf(String.raw`{\rtf1\ansi\ansicpg1251{\fonttbl{\f0\fcharset204 Arial;}{\f1\fcharset128 MS Mincho;}}\f0 \'cb\'e8\'f1\'e0 \f1 \'8c\'cf\par}`).text).toBe('Лиса 狐');
    expect(rtf(String.raw`{\rtf1\ansi\uc1 a\u8364\'80b {\uc2 \u229 xx}c\u-3913?}`).text).toBe('a€b åc\uf0b7');
  });
  it('with links, notes and a field', () => {
    const doc = rtf(String.raw`{\rtf1\ansi{\stylesheet{\s0 Normal;}{\s1\b\fs32 heading 1;}}\pard\plain\s1\b\fs32 Rubrik\par\pard\plain Se {\field{\*\fldinst{HYPERLINK "https://vim.org"}}{\fldrslt{\ul Vim}}} nu{\super\chftn{\footnote\pard\plain{\super\chftn} En not}}.\par}`);
    expect(doc.lines[0].style).toBe('h1');
    expect(marked(doc)).toContain('link=https://vim.org:Vim');
    expect(Object.values(doc.meta.objects).map((o) => o.kind)).toEqual(['note']);
    expect(new TextDecoder().decode(doc.meta.parts!['word/footnotes.xml'])).toContain('En not');
  });
});

describe('what a file is', () => {
  it('is seen from what is in it', () => {
    expect(kindOf(ascii('PK\x03\x04…'), 'brev.md')).toBe('docx');
    expect(kindOf(file('old.doc'), 'brev.docx')).toBe('doc');
    expect(kindOf(ascii('{\\rtf1 x}'), 'brev.doc')).toBe('rtf');
    expect(kindOf(ascii('{\\rtf1 x}'), 'om-rtf.txt')).toBe('text');
    expect(kindOf(ascii('\n<html><body>x'), 'brev.doc')).toBe('html');
    expect(kindOf(ascii('%PDF-1.7'), 'x')).toBe('pdf');
    expect(kindOf(ascii('# Hej'), 'a.md')).toBe('text');
  });
  it('and from its name when it is written', () => {
    expect(['a.docx', 'a.DOC', 'a.rtf', 'a.md', 'a'].map(kindFor)).toEqual(['docx', 'doc', 'rtf', 'text', 'text']);
  });
});

describe('tables', () => {
  it('have a grid that fits rows of different shapes', () => {
    const xml = table([[{ content: '', width: 3000 }], [{ content: '', width: 1000 }, { content: '', width: 2000 }]]);
    expect(xml).toContain('<w:gridCol w:w="1000"/><w:gridCol w:w="2000"/>');
    expect(xml).toContain('<w:gridSpan w:val="2"/>');
  });
});
