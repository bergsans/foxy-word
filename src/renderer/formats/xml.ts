// A small XML reader that remembers where everything stood in the source. That is
// the point of it: what Foxy Word does not understand can be copied out exactly.

export interface XmlElement {
  name: string;
  attrs: Record<string, string>;
  children: XmlElement[];
  /** Text directly inside the element. */
  text: string;
  /** The element's place in the source, and the place of its content. */
  start: number;
  end: number;
  contentStart: number;
  contentEnd: number;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export const decode = (text: string): string =>
  text.includes('&')
    ? text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, code: string) =>
        code[0] === '#' ? String.fromCodePoint(code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)) : (ENTITIES[code] ?? whole))
    : text;

/** Characters that XML has no way to write are left out. */
export const encode = (text: string): string =>
  text
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
    .replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const TAG = /<(?:!--[\s\S]*?--|!\[CDATA\[([\s\S]*?)\]\]|[?!][^>]*|(\/?)([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?))>/g;
const ATTR = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

const NAMESPACES: Record<string, string> = {
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main': 'w',
  'http://purl.oclc.org/ooxml/wordprocessingml/main': 'w',
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships': 'r',
  'http://purl.oclc.org/ooxml/officeDocument/relationships': 'r',
  'http://schemas.openxmlformats.org/drawingml/2006/main': 'a',
  'http://schemas.openxmlformats.org/officeDocument/2006/math': 'm',
  'http://schemas.openxmlformats.org/markup-compatibility/2006': 'mc',
  'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing': 'wp',
};

/** Reads a document. Names come back with Word's usual prefixes, whatever the file calls them. */
export function parseXml(source: string): XmlElement {
  const root: XmlElement = { name: '', attrs: {}, children: [], text: '', start: 0, end: source.length, contentStart: 0, contentEnd: source.length };
  const stack = [root];
  const rename = new Map<string, string>();
  let last = 0;
  TAG.lastIndex = 0;
  for (let match = TAG.exec(source); match; match = TAG.exec(source)) {
    const top = stack[stack.length - 1];
    if (match.index > last) top.text += decode(source.slice(last, match.index));
    last = TAG.lastIndex;
    const [, cdata, closing, rawName, rawAttrs, empty] = match;
    if (cdata !== undefined) {
      top.text += cdata;
      continue;
    }
    if (!rawName) continue;
    if (closing) {
      if (stack.length === 1) throw new Error('XML: an element is closed that was never opened');
      top.contentEnd = match.index;
      top.end = last;
      stack.pop();
      continue;
    }
    const attrs: Record<string, string> = {};
    if (rawAttrs) {
      for (const [, name, double, single] of rawAttrs.matchAll(ATTR)) {
        const value = decode(double ?? single ?? '');
        if (name.startsWith('xmlns:') && NAMESPACES[value] && NAMESPACES[value] !== name.slice(6)) rename.set(name.slice(6), NAMESPACES[value]);
        attrs[name] = value;
      }
    }
    const canonical = (name: string) => {
      const colon = name.indexOf(':');
      const prefix = colon < 0 ? undefined : rename.get(name.slice(0, colon));
      return prefix ? prefix + name.slice(colon) : name;
    };
    const element: XmlElement = {
      name: rename.size ? canonical(rawName) : rawName,
      attrs: rename.size ? Object.fromEntries(Object.entries(attrs).map(([k, v]) => [canonical(k), v])) : attrs,
      children: [], text: '', start: match.index, end: last, contentStart: last, contentEnd: last,
    };
    top.children.push(element);
    if (!empty) stack.push(element);
  }
  if (stack.length > 1) throw new Error(`XML: ${stack[stack.length - 1].name} is never closed`);
  return root;
}

export const child = (element: XmlElement | undefined, name: string): XmlElement | undefined => element?.children.find((c) => c.name === name);
export const all = (element: XmlElement | undefined, name: string): XmlElement[] => element?.children.filter((c) => c.name === name) ?? [];
export function* descend(element: XmlElement): Generator<XmlElement> {
  for (const c of element.children) {
    yield c;
    yield* descend(c);
  }
}
/** On/off properties: present means on, unless they say otherwise. */
export const isOn = (element: XmlElement | undefined): boolean => !!element && !/^(0|false|off|none)$/i.test(element.attrs['w:val'] ?? '');
