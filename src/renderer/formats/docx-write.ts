// Writes Word files. A document that was opened from a file is written back into
// that file: only the text and what our own formatting needs are replaced.
import { zipSync, type Zippable } from 'fflate';
import { locale } from '../../shared/i18n';
import type { DocMeta, DocObject, NoteText, RichDocument } from '../../shared/document';
import { BODY, OBJECT, PAGE_BREAK, SOFT_BREAK, startsWithIndent, type Mark, type Para, type Span } from '../../shared/rich';
import { tongueIn } from '../../shared/tongue';
import { alignmentOf, bytes, FIRST_INDENT, FIRST_LINE, INLINE_CODE, INLINE_CODE_NAMES, JC, ordered, PARA_ORDER, RUN_ORDER, STEP, text, WORD_NAME } from './docx-common';
import { mainPart, notePart, readStyles, relationships, resolvePath, type NoteKind, type Relationship } from './docx-read';
import { noteKind, noteOf } from './notes';
import { drawing, pictureKind } from './wordml';
import { all, child, descend, encode, parseXml, type XmlElement } from './xml';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const CONTENT = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
const APP = 'Foxy Word';

/** For files without any styles, which are rare but allowed. */
const BARE_STYLES = `${HEAD}<w:styles xmlns:w="${W}"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`;

/** The files of a typeface, for putting it inside the document. */
export interface FontFiles {
  regular?: Uint8Array;
  bold?: Uint8Array;
  italic?: Uint8Array;
  boldItalic?: Uint8Array;
  generic?: string;
}

/** The typefaces that a document uses, in its notes as well. */
export const fontsIn = ({ meta, spans }: RichDocument): string[] =>
  [meta.font, ...[spans, ...Object.values(meta.objects).map(({ note }) => note?.spans ?? [])].flat().filter((span) => span.mark === 'font').map((span) => span.value)];

export const writeDocx = (document: RichDocument, fonts: Record<string, FontFiles> = {}): Uint8Array => pack(writeParts(document, fonts));

/** The files inside a Word file. Older formats are made from them. */
export function writeParts(document: RichDocument, fonts: Record<string, FontFiles> = {}): Record<string, Uint8Array> {
  const { meta } = document;
  const parts: Record<string, Uint8Array> = { ...meta.parts };
  const existing = Object.keys(parts).length > 0;
  const main = existing ? mainPart(parts) : 'word/document.xml';
  const folder = main.slice(0, main.lastIndexOf('/') + 1);
  /** Files that Word has never touched can be made anew, so that they follow our settings. */
  const ours = !existing || new RegExp(`<Application>${APP}</Application>`).test(text(parts['docProps/app.xml']));
  /** So that Word knows how it is spelt. */
  const tongue = tongueIn(document.text)?.locale ?? locale();

  const rels = existing ? relationships(parts, main) : [];
  const partOf = (type: string, name: string) => {
    const rel = rels.find((r) => r.type === type && !r.external);
    return rel ? resolvePath(main, rel.target) : folder + name;
  };
  const addRel = relating(rels);

  // ---- styles
  const stylesPart = partOf('styles', 'styles.xml');
  if (ours) parts[stylesPart] = bytes(ourStyles(meta, tongue));
  else parts[stylesPart] = bytes(adjustNormal(text(parts[stylesPart]) || BARE_STYLES, meta));
  addRel('styles', stylesPart.slice(folder.length));
  let stylesXml = text(parts[stylesPart]);
  const { styles, defaults } = readStyles(stylesXml);
  const missing: string[] = [];
  const idOf = (name: string, type: 'paragraph' | 'character' = 'paragraph'): string => {
    const names = name === INLINE_CODE ? INLINE_CODE_NAMES : [name.toLowerCase()];
    const known = [...styles.values()].find((s) => names.includes(s.name) && s.type === type);
    if (known) return known.id;
    const xml = ourStyle(name, meta);
    const id = /w:styleId="([^"]+)"/.exec(xml)![1];
    if (!missing.some((m) => m.includes(`w:styleId="${id}"`))) missing.push(xml);
    return id;
  };

  // ---- numbering
  const numberingPart = partOf('numbering', 'numbering.xml');
  const numbering = ours ? '' : text(parts[numberingPart]);
  const knownNumbers = new Set([...numbering.matchAll(/<w:num\b[^>]*w:numId="(\d+)"/g)].map((m) => m[1]));
  let nextAbstract = Math.max(-1, ...[...numbering.matchAll(/w:abstractNumId="(\d+)"/g)].map((m) => Number(m[1]))) + 1;
  let nextNumber = Math.max(0, ...[...knownNumbers].map(Number)) + 1;
  const newAbstracts: string[] = [];
  const newNumbers: string[] = [];
  const abstracts: Partial<Record<'bullet' | 'number', number>> = {};
  let bulletNumber: number | undefined;
  const numberFor = (kind: 'bullet' | 'number', restart: boolean): number => {
    if (kind === 'bullet' && bulletNumber !== undefined) return bulletNumber;
    if (abstracts[kind] === undefined) {
      abstracts[kind] = nextAbstract++;
      newAbstracts.push(abstractNumber(abstracts[kind]!, kind));
    }
    const id = nextNumber++;
    newNumbers.push(`<w:num w:numId="${id}"><w:abstractNumId w:val="${abstracts[kind]}"/>${restart ? '<w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride>' : ''}</w:num>`);
    if (kind === 'bullet') bulletNumber = id;
    return id;
  };

  /** What a style says about its paragraphs, or the one that it is based on. */
  const fromStyle = (id: string | undefined, name: string, key: string): string | undefined => {
    const seen = new Set<string>();
    for (let style = styles.get(id ?? ''); style && !seen.has(style.id); style = style.basedOn ? styles.get(style.basedOn) : undefined) {
      seen.add(style.id);
      const value = child(child(style.element, 'w:pPr'), name)?.attrs[key];
      if (value !== undefined) return value;
    }
    return child(child(child(defaults, 'w:pPrDefault'), 'w:pPr'), name)?.attrs[key];
  };
  const styleFirstLine = (id: string): number => Number(fromStyle(id, 'w:ind', 'w:firstLine') ?? 0);

  // ---- pictures that have been put in here
  const media = new Map<Uint8Array, string>();
  let lastPicture = Math.max(0, ...[...text(parts[main]).matchAll(/<wp:docPr\b[^>]*\bid="(\d+)"/g)].map(([, id]) => Number(id)));
  const pictureXml = ({ data, width = 200, height = 150, label }: DocObject, relate: typeof addRel): string => {
    let name = media.get(data!);
    if (!name) {
      const kind = pictureKind(data!) ?? 'png';
      let n = 1;
      while (parts[`${folder}media/picture${n}.${kind}`]) n++;
      media.set(data!, (name = `media/picture${n}.${kind}`));
      parts[folder + name] = data!;
    }
    return `<w:r>${drawing(relate('image', name), ++lastPicture, width, height, label)}</w:r>`;
  };

  // ---- the text, and what the notes say
  /** `note`: what comes first in it, and the style of a paragraph that has none of its own. */
  function tell({ text: all, lines: paras, spans, objects }: NoteText, relate: typeof addRel, paragraphs: DocMeta['paragraphs'], note?: { lead: string; style?: string }): string[] {
    const lines = all.split('\n');
    const usable = soundAnchors(spans, objects);
    const out: string[] = [];
    let pos = 0;
    let currentNumber: number | undefined;
    let endsWithTable = false;
    lines.forEach((line, index) => {
      const from = pos;
      pos += line.length + 1;
      const para = paras[index] ?? BODY;
      const block = line[0] === OBJECT ? spans.find((s) => s.mark === 'object' && s.from === from) : undefined;
      const object = block && objects[block.value];
      if (object?.block) {
        const anchorsAt = (at: number) => spans.filter((s) => s.from === at && usable.has(s)).map((s) => objects[s.value]?.xml ?? '').join('');
        out.push(anchorsAt(from) + object.xml);
        endsWithTable = /^<w:tbl\b/.test(object.xml);
        if (line.length === 1) {
          out.push(anchorsAt(from + 1));
          return;
        }
      }
      endsWithTable = false;
      if (!para.list && !para.level) currentNumber = undefined;
      let properties = '';
      if (para.list) {
        let id = para.numId && (knownNumbers.has(para.numId) || !existing) ? para.numId : undefined;
        if (!id && !(para.styleId && !para.numId && styles.has(para.styleId))) {
          if (para.list === 'number') currentNumber ??= numberFor('number', true);
          id = String(para.list === 'number' ? currentNumber : numberFor('bullet', false));
        }
        if (id) properties += `<w:numPr><w:ilvl w:val="${Math.min(8, Math.round(para.level ?? 0))}"/><w:numId w:val="${id}"/></w:numPr>`;
      }
      out.push(`<w:p>${paragraphProperties(para, index, properties)}${index ? '' : (note?.lead ?? '')}${content(from, from + line.length)}</w:p>`);
    });
    if (endsWithTable) out.push('<w:p/>');
    return out;

    function paragraphProperties(para: Para, index: number, properties: string): string {
      const indented = para.style === 'body' && !para.list && startsWithIndent(paras, (i) => lines[i].length, index, paragraphs);
      let xml = para.rest ?? '';
      let styleIndent = false;
      const normal = [...styles.values()].find((s) => s.isDefault && s.type === 'paragraph');
      let used = normal?.id;
      const use = (id: string) => (xml += `<w:pStyle w:val="${encode((used = id))}"/>`);
      if (para.styleId && styles.has(para.styleId)) {
        if (!styles.get(para.styleId)!.isDefault) use(para.styleId);
        styleIndent = styleFirstLine(para.styleId) > 0;
      } else if (para.style !== 'body' && para.style !== 'block') {
        use(idOf(WORD_NAME[para.style]));
      } else if (para.list) {
        use(idOf('List Paragraph'));
      } else if (note) {
        if (note.style) use(note.style);
        styleIndent = !!note.style && styleFirstLine(note.style) > 0;
      } else {
        styleIndent = !!normal && styleFirstLine(normal.id) > 0;
        if (indented && !styleIndent && (ours || [...styles.values()].some((s) => s.name === FIRST_INDENT))) {
          use(idOf('Body Text First Indent'));
          styleIndent = true;
        }
      }
      xml += properties;
      // To the left is also a way to stand, when the style says something else.
      const usual = alignmentOf(fromStyle(styles.has(used ?? '') ? used : normal?.id, 'w:jc', 'w:val')) ?? 'left';
      if ((para.align ?? 'left') !== usual && !/<w:jc\b/.test(xml)) xml += `<w:jc w:val="${JC[para.align ?? 'left']}"/>`;
      if (!para.list) {
        const left = para.level ? ` w:left="${Math.round(para.level * STEP)}"` : '';
        const first = para.style === 'body' && indented !== styleIndent ? ` w:firstLine="${indented ? (meta.firstLine ?? FIRST_LINE) : 0}"` : '';
        if (left || first) xml += `<w:ind${left}${first}/>`;
      }
      return ordered(xml, PARA_ORDER, 'w:pPr');
    }

    function content(from: number, to: number): string {
      const here = spans.filter((s) => (s.mark === 'anchor' ? s.from >= from && s.from <= to && usable.has(s) : s.from < to && s.to > from));
      const anchors = here.filter((s) => s.mark === 'anchor');
      const cuts = new Set([from, to, ...here.flatMap((s) => [Math.max(from, s.from), Math.min(to, s.to)])]);
      const points = [...cuts].sort((a, b) => a - b);

      let xml = '';
      let open: Partial<Record<'link' | 'ins', string>> = {};
      const change = (next: typeof open) => {
        if (next.ins === open.ins && next.link === open.link) return;
        if (open.ins) xml += `</${/^<([^\s>]+)/.exec(open.ins)![1]}>`;
        if (open.link) xml += '</w:hyperlink>';
        if (next.link) {
          const [address, place] = next.link.startsWith('#') ? ['', next.link.slice(1)] : [next.link, ''];
          xml += address ? `<w:hyperlink r:id="${relate('hyperlink', address, true)}">` : `<w:hyperlink w:anchor="${encode(place)}">`;
        }
        if (next.ins) xml += next.ins;
        open = next;
      };
      points.forEach((point, i) => {
        for (const { value } of anchors.filter((a) => a.from === point)) {
          // Range markers may stand inside a link, but a deletion may not stand inside an insertion.
          if (open.ins) change({ link: open.link });
          xml += objects[value]?.xml ?? '';
        }
        const end = points[i + 1];
        if (end === undefined) return;
        const marks = here.filter((s) => s.mark !== 'anchor' && s.from <= point && s.to >= end);
        const value = (mark: Mark) => marks.find((m) => m.mark === mark)?.value;
        change({ link: value('link'), ins: value('ins') });
        const object = marks.find((m) => m.mark === 'object');
        const it = object && objects[object.value];
        if (object) xml += it?.kind === 'note' ? (note ? '' : noteMark(it)) : it?.data ? pictureXml(it, relate) : (it?.xml ?? '');
        else xml += run(all.slice(point, end), marks);
      });
      change({});
      return xml;
    }

    function run(value: string, marks: Span[]): string {
      let properties = '';
      for (const { mark, value: v } of marks) {
        if (mark === 'rest') properties = v + properties;
        else if (mark === 'bold') properties += '<w:b/><w:bCs/>';
        else if (mark === 'italic') properties += '<w:i/><w:iCs/>';
        else if (mark === 'strike') properties += '<w:strike/>';
        else if (mark === 'underline') properties += `<w:u w:val="${v || 'single'}"/>`;
        else if (mark === 'highlight') properties += `<w:highlight w:val="${v || 'yellow'}"/>`;
        else if (mark === 'sup' || mark === 'sub') properties += `<w:vertAlign w:val="${mark === 'sup' ? 'superscript' : 'subscript'}"/>`;
        else if (mark === 'color') properties += `<w:color w:val="${v}"/>`;
        else if (mark === 'size') properties += `<w:sz w:val="${Math.round(Number(v) * 2)}"/><w:szCs w:val="${Math.round(Number(v) * 2)}"/>`;
        else if (mark === 'font') properties += `<w:rFonts w:ascii="${encode(v)}" w:hAnsi="${encode(v)}" w:cs="${encode(v)}"/>`;
        else if (mark === 'code') properties += `<w:rStyle w:val="${idOf(INLINE_CODE, 'character')}"/>`;
        else if (mark === 'link') properties += `<w:rStyle w:val="${idOf('Hyperlink', 'character')}"/>`;
      }
      const pieces = value.split(new RegExp(`([\\t${SOFT_BREAK}${PAGE_BREAK}\u2011\u00ad])`)).filter(Boolean).map((piece) => {
        switch (piece) {
          case '\t': return '<w:tab/>';
          case SOFT_BREAK: return '<w:br/>';
          case PAGE_BREAK: return '<w:br w:type="page"/>';
          case '\u2011': return '<w:noBreakHyphen/>';
          case '\u00ad': return '<w:softHyphen/>';
          default: {
            const clean = encode(piece.replaceAll(OBJECT, ''));
            return clean && `<w:t${/^\s|\s$|\s\s/.test(clean) ? ' xml:space="preserve"' : ''}>${clean}</w:t>`;
          }
        }
      }).join('');
      return pieces && `<w:r>${ordered(properties, RUN_ORDER, 'w:rPr')}${pieces}</w:r>`;
    }
  }

  // ---- notes
  const noteFiles: Partial<Record<NoteKind, NoteFile>> = {};
  const noteFile = (kind: NoteKind): NoteFile => (noteFiles[kind] ??= openNotes(kind, parts, folder));
  /** The mark of a note. What it says goes into the file for the notes, if it is new or has been changed, or if there are two marks for one and the same. */
  function noteMark(object: DocObject): string {
    const kind = noteKind(object);
    const file = noteFile(kind);
    const id = /Reference\b[^>]*\bw:id="([^"]*)"/.exec(object.xml)?.[1];
    const old = id === undefined ? undefined : file.notes.get(id);
    const own = !!old && !file.used.has(id!);
    const number = own ? id! : String(file.next++);
    file.used.add(number);
    const was = old ? file.source.slice(old.start, old.end) : '';
    // Our own lists are made anew each time, so what is in one has to be written again.
    if (object.note || !old || (ours && /<w:numPr\b/.test(was))) file.written.set(number, noteXml(kind, number, noteOf(meta, object), file, old));
    else if (!own) file.written.set(number, was.replace(/(\bw:id=")[^"]*/, `$1${number}`));
    if (id !== undefined) return object.xml.replace(/(Reference\b[^>]*\bw:id=")[^"]*/, `$1${number}`);
    return `<w:r><w:rPr><w:rStyle w:val="${idOf(`${kind} reference`, 'character')}"/></w:rPr><w:${kind}Reference w:id="${number}"/></w:r>`;
  }
  function noteXml(kind: NoteKind, id: string, told: NoteText, file: NoteFile, old?: XmlElement): string {
    const { source, relate } = file;
    // The number that stands before it looks as it did, and so does the text.
    const first = child(old, 'w:p');
    const mark = first && [...descend(first)].find((e) => e.name === 'w:r' && child(e, `w:${kind}Ref`));
    const space = first ? /^[ \t\u00a0]*/.exec(started(first))![0] : ' ';
    const lead = mark || !old ? (mark ? source.slice(mark.start, mark.end) : `<w:r><w:rPr><w:rStyle w:val="${idOf(`${kind} reference`, 'character')}"/></w:rPr><w:${kind}Ref/></w:r>`)
      + (space && `<w:r>${space.includes('\t') ? '<w:tab/>' : `<w:t xml:space="preserve">${space}</w:t>`}</w:r>`) : '';
    const style = old ? child(child(first, 'w:pPr'), 'w:pStyle')?.attrs['w:val'] : idOf(`${kind} text`);
    const opening = old ? source.slice(old.start, old.contentStart).replace(/\/>$/, '>').replace(/(\bw:id=")[^"]*/, `$1${id}`) : `<w:${kind} w:id="${id}">`;
    return `${opening}${tell(told, relate, 'space', { lead, style }).join('')}</${/^<([^\s/>]+)/.exec(opening)![1]}>`;
  }

  // ---- put the document together again
  const out = tell({ ...document, objects: meta.objects }, addRel, meta.paragraphs);
  const before = existing ? text(parts[main]) : '';
  if (existing) {
    const source = text(parts[main]);
    const root = parseXml(source).children[0];
    const body = child(root, 'w:body')!;
    let opening = source.slice(0, body.contentStart);
    const last = body.children.filter((c) => c.name === 'w:sectPr').pop();
    if (!/xmlns:w="/.test(opening)) opening = opening.replace(/(<[^\s?!>/]+:document\b)/, `$1 xmlns:w="${W}"`);
    if (!/xmlns:r="/.test(opening)) opening = opening.replace(/(<[^\s?!>/]+:document\b)/, `$1 xmlns:r="${R}"`);
    parts[main] = bytes(opening + out.join('') + (last ? source.slice(last.start, last.end) : '') + source.slice(body.contentEnd));
  } else {
    parts[main] = bytes(`${HEAD}<w:document xmlns:w="${W}" xmlns:r="${R}"><w:body>${out.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1418" w:right="1418" w:bottom="1418" w:left="1418" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  }

  // A picture that nobody can see any more goes out of the file as well.
  const now = text(parts[main]);
  for (const { id, target } of rels.filter(({ id, type, external }) => type === 'image' && !external && before.includes(`"${id}"`) && !now.includes(`"${id}"`))) {
    rels.splice(rels.findIndex((rel) => rel.id === id), 1);
    const path = resolvePath(main, target);
    const others = Object.keys(parts).filter((part) => part.endsWith('.rels') && part !== relsOf(main)).some((part) => text(parts[part]).includes(path.slice(path.lastIndexOf('/') + 1)));
    if (!others && !rels.some((rel) => !rel.external && resolvePath(main, rel.target) === path)) delete parts[path];
  }

  for (const kind of ['footnote', 'endnote'] as const) {
    const marks = (source: string) => new Set([...source.matchAll(new RegExp(`${kind}Reference\\b[^<>]*:id="([^"]*)"`, 'g'))].map((found) => found[1]));
    const [had, has] = [marks(before), marks(text(parts[main]))];
    // A note goes when its mark goes, and nobody can read it any more.
    const gone = had.size > has.size || noteFiles[kind] ? [...noteFile(kind).notes.keys()].filter((id) => had.has(id) && !has.has(id)) : [];
    const file = noteFiles[kind];
    if (!file || !(file.written.size || gone.length)) continue;
    for (const id of gone) file.written.set(id, '');
    parts[file.part] = bytes(file.finish());
    if (file.rels.length) parts[relsOf(file.part)] = bytes(mergeRels(text(parts[relsOf(file.part)]), file.rels));
    addRel(`${kind}s`, file.part.slice(folder.length));
  }

  if (missing.length) {
    stylesXml = stylesXml.replace(/<\/([\w]+:)?styles>\s*$/, (end) => missing.join('') + end);
    parts[stylesPart] = bytes(stylesXml);
  }
  if (newNumbers.length) {
    const from = numbering || `${HEAD}<w:numbering xmlns:w="${W}"></w:numbering>`;
    // All the definitions have to come before the first list that uses one.
    const at = /<w:num\b/.exec(from)?.index ?? from.search(/<w:numIdMacAtCleanup|<\/w:numbering>/);
    const withKinds = from.slice(0, at) + newAbstracts.join('') + from.slice(at);
    parts[numberingPart] = bytes(withKinds.replace(/(<w:numIdMacAtCleanup\b[^>]*\/>)?\s*<\/w:numbering>/, (end) => newNumbers.join('') + end));
    addRel('numbering', numberingPart.slice(folder.length));
  } else if (ours) {
    delete parts[numberingPart];
    const at = rels.findIndex((r) => r.type === 'numbering');
    if (at >= 0) rels.splice(at, 1);
  }

  if (ours) {
    const used = [...new Set(fontsIn(document))].filter((name) => fonts[name]);
    const embedded = embedFonts(parts, folder, used, fonts);
    addRel('fontTable', 'fontTable.xml');
    addRel('settings', 'settings.xml');
    parts[`${folder}settings.xml`] = bytes(`${HEAD}<w:settings xmlns:w="${W}">${embedded ? '<w:embedTrueTypeFonts/>' : ''}<w:defaultTabStop w:val="${STEP}"/><w:characterSpacingControl w:val="doNotCompress"/>${(['footnote', 'endnote'] as const).filter((kind) => parts[`${folder}${kind}s.xml`]).map((kind) => `<w:${kind}Pr><w:${kind} w:id="-1"/><w:${kind} w:id="0"/></w:${kind}Pr>`).join('')}<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat><w:themeFontLang w:val="${tongue}"/></w:settings>`);
    parts['docProps/app.xml'] = bytes(`${HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>${APP}</Application></Properties>`);
    const today = new Date().toISOString().replace(/\.\d+/, '');
    const created = /<dcterms:created[^>]*>([^<]+)</.exec(text(parts['docProps/core.xml']))?.[1] ?? today;
    parts['docProps/core.xml'] = bytes(`${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dcterms:created xsi:type="dcterms:W3CDTF">${created}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${today}</dcterms:modified></cp:coreProperties>`);
    parts['_rels/.rels'] = bytes(`${HEAD}<Relationships xmlns="${REL}"><Relationship Id="rId1" Type="${R}/officeDocument" Target="${main}"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="${R}/extended-properties" Target="docProps/app.xml"/></Relationships>`);
  }
  parts[relsOf(main)] = bytes(mergeRels(text(parts[relsOf(main)]), rels));
  parts['[Content_Types].xml'] = bytes(contentTypes(text(parts['[Content_Types].xml']), parts, { main, stylesPart, numberingPart, folder }));
  return parts;
}

function pack(parts: Record<string, Uint8Array>): Uint8Array {
  // The table of contents of the package has to come first.
  const zip: Zippable = { '[Content_Types].xml': parts['[Content_Types].xml'], '_rels/.rels': parts['_rels/.rels'] };
  for (const [name, data] of Object.entries(parts)) zip[name] ??= /\.(png|jpe?g|gif|zip)$/i.test(name) ? [data, { level: 0 }] : data;
  return zipSync(zip, { level: 6 });
}

/** Leaves out halves of things that belong in pairs, when the other half has been deleted. */
function soundAnchors(spans: readonly Span[], objects: DocMeta['objects']): Set<Span> {
  const good = new Set<Span>();
  const pairs = new Map<string, Span>();
  const fields: Span[][] = [];
  for (const span of spans.filter((s) => s.mark === 'anchor').sort((a, b) => a.from - b.from)) {
    const xml = objects[span.value]?.xml ?? '';
    const range = /^<w:(\w+?)(Range)?(Start|End)\b[^>]*w:id="([^"]*)"/.exec(xml);
    const field = /<w:fldChar\b[^>]*w:fldCharType="(\w+)"/.exec(xml)?.[1];
    if (range) {
      const key = `${range[1]}${range[4]}`;
      if (range[3] === 'Start') pairs.set(key, span);
      else if (pairs.has(key)) good.add(pairs.get(key)!).add(span);
      // Some programs write one half only. That is how the file was, so that is how it stays.
      const partner = new RegExp(`^<w:${range[1]}${range[2] ?? ''}${range[3] === 'Start' ? 'End' : 'Start'}\\b[^>]*w:id="${range[4]}"`);
      if (!Object.values(objects).some((o) => partner.test(o.xml))) good.add(span);
    } else if (field === 'begin') fields.push([span]);
    else if (field || /<w:(del)?instrText\b/i.test(xml)) {
      fields[fields.length - 1]?.push(span);
      if (field === 'end') for (const part of fields.pop() ?? []) good.add(part);
    } else good.add(span);
  }
  return good;
}

// ---------------------------------------------------------------- notes

/** The part of the file where the notes of one kind are, and what is to become of it. */
interface NoteFile {
  part: string;
  source: string;
  notes: Map<string, XmlElement>;
  /** Those that have a mark already. */
  used: Set<string>;
  /** What is new or different. Nothing at all is what is left of a note that is gone. */
  written: Map<string, string>;
  next: number;
  rels: Relationship[];
  relate: (type: string, target: string, external?: boolean) => string;
  finish(): string;
}
function openNotes(kind: NoteKind, parts: Readonly<Record<string, Uint8Array>>, folder: string): NoteFile {
  const known = Object.keys(parts).length ? notePart(parts, kind) : undefined;
  const line = (id: number, type: string) => `<w:${kind} w:type="${type}" w:id="${id}"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:${type}/></w:r></w:p></w:${kind}>`;
  const source = known ? text(parts[known]) : `${HEAD}<w:${kind}s xmlns:w="${W}" xmlns:r="${R}">${line(-1, 'separator')}${line(0, 'continuationSeparator')}</w:${kind}s>`;
  const root = parseXml(source).children[0];
  const notes = new Map(all(root, `w:${kind}`).filter(({ attrs }) => !/separator|notice/i.test(attrs['w:type'] ?? '')).map((element) => [element.attrs['w:id'], element]));
  const rels = known ? relationships(parts, known) : [];
  const written: NoteFile['written'] = new Map();
  return {
    part: known ?? `${folder}${kind}s.xml`, source, notes, written, rels, used: new Set(), relate: relating(rels),
    next: Math.max(0, ...all(root, `w:${kind}`).map(({ attrs }) => Number(attrs['w:id']) || 0)) + 1,
    finish() {
      let [out, at] = ['', 0];
      for (const [id, { start, end }] of notes) {
        const now = written.get(id);
        if (now === undefined) continue;
        out += source.slice(at, start) + now;
        at = end;
      }
      out += source.slice(at, root.contentEnd) + [...written].filter(([id]) => !notes.has(id)).map(([, xml]) => xml).join('') + source.slice(root.contentEnd);
      for (const [prefix, address] of [['w', W], ['r', R]]) if (!out.includes(`xmlns:${prefix}="`)) out = out.replace(new RegExp(`(<[^\\s?!>/]*${kind}s\\b)`), `$1 xmlns:${prefix}="${address}"`);
      return out;
    },
  };
}
/** The spaces that an element begins with, and the first word. */
function started(element: XmlElement): string {
  let out = '';
  for (const each of descend(element)) {
    if (each.name === 'w:t') out += each.text;
    else if (each.name === 'w:tab' && !each.attrs['w:val']) out += '\t';
    if (/\S/.test(out)) break;
  }
  return out;
}

// ---------------------------------------------------------------- package

/** Gives everything outside a part that it refers to a name, once. */
const relating = (rels: Relationship[]) => (type: string, target: string, external = false): string => {
  const found = rels.find((r) => r.type === type && r.target === target && r.external === external);
  if (found) return found.id;
  let n = rels.length + 1;
  while (rels.some((r) => r.id === `rId${n}`)) n++;
  rels.push({ id: `rId${n}`, type, target, external });
  return `rId${n}`;
};
const relsOf = (part: string): string => {
  const slash = part.lastIndexOf('/') + 1;
  return `${part.slice(0, slash)}_rels/${part.slice(slash)}.rels`;
};

function mergeRels(source: string, rels: { id: string; type: string; target: string; external: boolean }[]): string {
  const known = source ? all(parseXml(source).children[0], 'Relationship') : [];
  const kept = known.filter((k) => rels.some((r) => r.id === k.attrs.Id)).map((k) => source.slice(k.start, k.end));
  const added = rels.filter((r) => !known.some((k) => k.attrs.Id === r.id))
    .map((r) => `<Relationship Id="${r.id}" Type="${R}/${r.type}" Target="${encode(r.target)}"${r.external ? ' TargetMode="External"' : ''}/>`);
  return `${HEAD}<Relationships xmlns="${REL}">${[...kept, ...added].join('')}</Relationships>`;
}

function contentTypes(source: string, parts: Record<string, Uint8Array>, where: { main: string; stylesPart: string; numberingPart: string; folder: string }): string {
  let xml = source || `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/></Types>`;
  const add = (entry: string) => (xml = xml.replace(/<\/Types>\s*$/, `${entry}</Types>`));
  const override = (part: string, type: string) => {
    if (parts[part] && !xml.toLowerCase().includes(`partname="/${part.toLowerCase()}"`)) add(`<Override PartName="/${part}" ContentType="${type}"/>`);
  };
  override(where.main, `${CONTENT}.document.main+xml`);
  override(where.stylesPart, `${CONTENT}.styles+xml`);
  override(where.numberingPart, `${CONTENT}.numbering+xml`);
  for (const kind of ['footnotes', 'endnotes']) override(`${where.folder}${kind}.xml`, `${CONTENT}.${kind}+xml`);
  override(`${where.folder}settings.xml`, `${CONTENT}.settings+xml`);
  override(`${where.folder}fontTable.xml`, `${CONTENT}.fontTable+xml`);
  override('docProps/core.xml', 'application/vnd.openxmlformats-package.core-properties+xml');
  override('docProps/app.xml', 'application/vnd.openxmlformats-officedocument.extended-properties+xml');
  for (const kind of ['png', 'jpeg', 'gif']) if (Object.keys(parts).some((part) => part.endsWith(`.${kind}`)) && !new RegExp(`Extension="${kind}"`, 'i').test(xml))
    xml = xml.replace(/(<Types[^>]*>)/, `$1<Default Extension="${kind}" ContentType="image/${kind}"/>`);
  if (Object.keys(parts).some((p) => p.endsWith('.odttf')) && !/Extension="odttf"/i.test(xml))
    xml = xml.replace(/(<Types[^>]*>)/, '$1<Default Extension="odttf" ContentType="application/vnd.openxmlformats-officedocument.obfuscatedFont"/>');
  // A part that is gone may not be mentioned.
  return xml.replace(/<Override\b[^>]*PartName="\/([^"]+)"[^>]*\/>/g, (entry, name: string) => (parts[decodeURIComponent(name)] || Object.keys(parts).some((p) => p.toLowerCase() === name.toLowerCase()) ? entry : ''));
}

function embedFonts(parts: Record<string, Uint8Array>, folder: string, names: string[], fonts: Record<string, FontFiles>): boolean {
  for (const part of Object.keys(parts)) if (part.startsWith(`${folder}fonts/`)) delete parts[part];
  let count = 0;
  const rels: string[] = [];
  const entries = names.map((name) => {
    const files = fonts[name];
    const embed = (['regular', 'bold', 'italic', 'boldItalic'] as const).map((kind) => {
      const data = files[kind];
      if (!data) return '';
      const n = ++count;
      const guid = crypto.randomUUID().toUpperCase();
      parts[`${folder}fonts/font${n}.odttf`] = obfuscate(data, guid);
      rels.push(`<Relationship Id="rId${n}" Type="${R}/font" Target="fonts/font${n}.odttf"/>`);
      return `<w:embed${kind[0].toUpperCase()}${kind.slice(1)} r:id="rId${n}" w:fontKey="{${guid}}"/>`;
    }).join('');
    const family = { serif: 'roman', 'sans-serif': 'swiss', monospace: 'modern' }[files.generic ?? 'serif'];
    return `<w:font w:name="${encode(name)}"><w:charset w:val="00"/><w:family w:val="${family}"/><w:pitch w:val="${files.generic === 'monospace' ? 'fixed' : 'variable'}"/>${embed}</w:font>`;
  });
  parts[`${folder}fontTable.xml`] = bytes(`${HEAD}<w:fonts xmlns:w="${W}" xmlns:r="${R}">${entries.join('')}</w:fonts>`);
  if (count) parts[`${folder}_rels/fontTable.xml.rels`] = bytes(`${HEAD}<Relationships xmlns="${REL}">${rels.join('')}</Relationships>`);
  else delete parts[`${folder}_rels/fontTable.xml.rels`];
  return count > 0;
}

/** Word wants the first 32 bytes of a typeface scrambled with its key, backwards. */
export function obfuscate(font: Uint8Array, guid: string): Uint8Array {
  const key = guid.replace(/-/g, '').match(/../g)!.map((hex) => parseInt(hex, 16)).reverse();
  const out = font.slice();
  for (let i = 0; i < 32; i++) out[i] ^= key[i % 16];
  return out;
}

function abstractNumber(id: number, kind: 'bullet' | 'number'): string {
  const levels = Array.from({ length: 9 }, (_, i) => {
    const format = kind === 'bullet' ? 'bullet' : ['decimal', 'lowerLetter', 'lowerRoman'][i % 3];
    const label = kind === 'bullet' ? '•–◦'[i % 3] : `%${i + 1}.`;
    return `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${label}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${(i + 1) * 425}" w:hanging="425"/></w:pPr></w:lvl>`;
  });
  return `<w:abstractNum w:abstractNumId="${id}"><w:multiLevelType w:val="hybridMultilevel"/>${levels.join('')}</w:abstractNum>`;
}

// ---------------------------------------------------------------- styles

const paragraphStyle = (id: string, name: string, properties: string, run: string, extra = '<w:qFormat/>', next = 'Normal') =>
  `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/>${next === id ? '' : `<w:next w:val="${next}"/>`}${extra}${properties ? `<w:pPr>${properties}</w:pPr>` : ''}${run ? `<w:rPr>${run}</w:rPr>` : ''}</w:style>`;

function ourStyle(name: string, meta: DocMeta): string {
  const size = (points: number) => `<w:sz w:val="${Math.round(points * 2)}"/><w:szCs w:val="${Math.round(points * 2)}"/>`;
  const { size: base } = meta;
  /** As in Tufte's books: size and italics tell the levels apart, not weight. */
  const heading = (n: number, scale: number, before: number, after: number) =>
    paragraphStyle(`Heading${n}`, `heading ${n}`, `<w:keepNext/><w:keepLines/><w:spacing w:before="${before}" w:after="${after}" w:line="264" w:lineRule="auto"/><w:outlineLvl w:val="${n - 1}"/>`, `${n > 1 ? '<w:i/><w:iCs/>' : ''}${size(base * scale)}`, '<w:uiPriority w:val="9"/><w:qFormat/>');
  const mono = '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/>';
  switch (name) {
    case 'Title': return paragraphStyle('Title', 'Title', '<w:keepNext/><w:spacing w:before="0" w:after="240" w:line="240" w:lineRule="auto"/>', size(base * 2.2), '<w:uiPriority w:val="10"/><w:qFormat/>');
    case 'Subtitle': return paragraphStyle('Subtitle', 'Subtitle', '<w:keepNext/><w:spacing w:before="0" w:after="360"/>', `<w:i/><w:iCs/>${size(base * 1.25)}`, '<w:uiPriority w:val="11"/><w:qFormat/>');
    case 'heading 1': return heading(1, 1.9, 480, 160);
    case 'heading 2': return heading(2, 1.4, 360, 100);
    case 'heading 3': return heading(3, 1.15, 280, 60);
    case 'heading 4': return heading(4, 1, 240, 60);
    case 'heading 5': return heading(5, 1, 240, 60);
    case 'heading 6': return heading(6, 1, 240, 60);
    case 'Quote': return paragraphStyle('Quote', 'Quote', '<w:spacing w:before="160" w:after="160"/><w:ind w:left="567" w:right="567"/>', '', '<w:uiPriority w:val="29"/><w:qFormat/>');
    case 'HTML Preformatted': return paragraphStyle('HTMLPreformatted', 'HTML Preformatted', '<w:spacing w:after="0" w:line="252" w:lineRule="auto"/>', `${mono}${size(base * 0.88)}`, '<w:uiPriority w:val="99"/>', 'HTMLPreformatted');
    case 'List Paragraph': return paragraphStyle('ListParagraph', 'List Paragraph', '<w:contextualSpacing/>', '', '<w:uiPriority w:val="34"/><w:qFormat/>', 'ListParagraph');
    case 'Body Text First Indent': return paragraphStyle('BodyTextFirstIndent', 'Body Text First Indent', `<w:ind w:firstLine="${meta.firstLine ?? FIRST_LINE}"/>`, '', '<w:uiPriority w:val="99"/><w:qFormat/>', 'BodyTextFirstIndent');
    case 'footnote text': case 'endnote text': return paragraphStyle(name === 'footnote text' ? 'FootnoteText' : 'EndnoteText', name, '<w:spacing w:after="0" w:line="252" w:lineRule="auto"/>', size(Math.max(8, Math.round(base * 0.84))), '<w:uiPriority w:val="99"/>', name === 'footnote text' ? 'FootnoteText' : 'EndnoteText');
    case 'footnote reference': case 'endnote reference': return `<w:style w:type="character" w:styleId="${name === 'footnote reference' ? 'FootnoteReference' : 'EndnoteReference'}"><w:name w:val="${name}"/><w:uiPriority w:val="99"/><w:rPr><w:vertAlign w:val="superscript"/></w:rPr></w:style>`;
    case 'Hyperlink': return '<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:uiPriority w:val="99"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>';
    case INLINE_CODE: return `<w:style w:type="character" w:customStyle="1" w:styleId="InlineCode"><w:name w:val="${INLINE_CODE}"/><w:rPr>${mono}</w:rPr></w:style>`;
    default: throw new Error(`No template for ${name}`);
  }
}

const normalSpacing = (meta: DocMeta): string => `<w:spacing w:after="${meta.paragraphs === 'space' ? Math.round((meta.gap || 8) * 20) : 0}" w:line="300" w:lineRule="auto"/>`;

function ourStyles(meta: DocMeta, tongue: string): string {
  const font = encode(meta.font);
  const size = Math.round(meta.size * 2);
  const names = ['Title', 'Subtitle', 'heading 1', 'heading 2', 'heading 3', 'heading 4', 'heading 5', 'heading 6', 'Quote', 'HTML Preformatted', 'List Paragraph', 'Body Text First Indent', 'footnote text', 'footnote reference', 'endnote text', 'endnote reference', 'Hyperlink', INLINE_CODE];
  return `${HEAD}<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:eastAsia="${font}" w:cs="${font}"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/><w:lang w:val="${tongue}" w:eastAsia="en-US" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault/></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr>${normalSpacing(meta)}</w:pPr></w:style><w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style><w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style><w:style w:type="numbering" w:default="1" w:styleId="NoList"><w:name w:val="No List"/><w:uiPriority w:val="99"/><w:semiHidden/></w:style>${names.map((name) => ourStyle(name, meta)).join('')}</w:styles>`;
}

/** In somebody else's document, a new typeface or size is a change to its ordinary style. */
function adjustNormal(source: string, meta: DocMeta): string {
  const original = meta.original;
  if (!original || (original.font === meta.font && original.size === meta.size)) return source;
  const root = parseXml(source).children[0];
  const normal = all(root, 'w:style').find((s) => s.attrs['w:type'] === 'paragraph' && /^(1|true|on)$/.test(s.attrs['w:default'] ?? ''));
  if (!normal) return source;
  const run = child(normal, 'w:rPr');
  let inside = run ? source.slice(run.contentStart, run.contentEnd) : '';
  if (original.font !== meta.font) inside += `<w:rFonts w:ascii="${encode(meta.font)}" w:hAnsi="${encode(meta.font)}" w:cs="${encode(meta.font)}"/>`;
  if (original.size !== meta.size) inside += `<w:sz w:val="${Math.round(meta.size * 2)}"/><w:szCs w:val="${Math.round(meta.size * 2)}"/>`;
  const next = ordered(inside, RUN_ORDER, 'w:rPr');
  if (run) return source.slice(0, run.start) + next + source.slice(run.end);
  // The run properties stand after the paragraph properties, and before anything about tables.
  const table = normal.children.find((c) => /^w:(tblPr|trPr|tcPr|tblStylePr)$/.test(c.name));
  const at = table?.start ?? normal.contentEnd;
  return source.slice(0, at) + next + source.slice(at);
}
