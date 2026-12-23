// Line numbers in the margin, counted from the line you are on.
import { RangeSetBuilder, type Extension } from '@codemirror/state';
import { gutter, GutterMarker, gutterLineClass, type EditorView } from '@codemirror/view';
import { headOn, isTex } from './latex';
import { isRich, richField } from './richtext';

class NumberMarker extends GutterMarker {
  constructor(readonly text: string, readonly elementClass = '') {
    super();
  }
  eq(other: NumberMarker): boolean {
    return other.text === this.text && other.elementClass === this.elementClass;
  }
  toDOM(): Text {
    return document.createTextNode(this.text);
  }
}

class StyleMarker extends GutterMarker {
  constructor(readonly elementClass: string) {
    super();
  }
  eq(other: StyleMarker): boolean {
    return other.elementClass === this.elementClass;
  }
}
const styles = new Map<string, StyleMarker>();
const styleMarker = (name: string): StyleMarker => {
  if (!styles.has(name)) styles.set(name, new StyleMarker(name));
  return styles.get(name)!;
};

/** Numbers beside headings have to sit on the heading's baseline, so they get its class. */
const alignWithText = gutterLineClass.compute(['doc', richField], (state) => {
  const builder = new RangeSetBuilder<GutterMarker>();
  if (isRich(state)) {
    state.field(richField).lines.forEach((para, i) => {
      if (para.style !== 'body') builder.add(state.doc.line(i + 1).from, state.doc.line(i + 1).from, styleMarker(`n-${para.style}`));
    });
  } else {
    // Headings in Markdown and LaTeX can be told from the text alone.
    const tex = isTex(state);
    let fence = false;
    let pos = 0;
    /** Where the line before begins, if it can be a heading that is underlined. */
    let above = -1;
    for (const line of state.doc.iterLines()) {
      if (tex) {
        const head = headOn(line);
        if (head) builder.add(pos, pos, styleMarker(head.replace('p-', 'n-')));
        pos += line.length + 1;
        continue;
      }
      if (/^\s*(```|~~~)/.test(line)) fence = !fence;
      const hashes = fence ? null : /^ {0,3}(?:(?:[-*+>]|\d{1,9}[.)]) {0,4}){0,3}(#{1,6})\s/.exec(line);
      const under = above < 0 || fence ? null : /^ {0,3}(=+|-+)\s*$/.exec(line);
      if (hashes) builder.add(pos, pos, styleMarker(`n-h${hashes[1].length}`));
      else if (under) for (const at of [above, pos]) builder.add(at, at, styleMarker(under[1][0] === '=' ? 'n-h1' : 'n-h2'));
      above = !hashes && !under && /^ {0,3}[^\s>#]/.test(line) && !/^ {0,3}(?:[-*+]|\d{1,9}[.)])\s/.test(line) ? pos : -1;
      pos += line.length + 1;
    }
  }
  return builder.finish();
});

export function lineNumbering(absolute: boolean, relative: boolean): Extension {
  if (!absolute && !relative) return [];
  const label = (view: EditorView, from: number): NumberMarker => {
    const { doc, selection } = view.state;
    const number = doc.lineAt(from).number;
    const current = doc.lineAt(selection.main.head).number;
    if (number !== current) return new NumberMarker(String(relative ? Math.abs(number - current) : number));
    // As in Vim, the only one that is the number of a line stands a little to the side.
    return new NumberMarker(absolute ? String(number) : '0', absolute && relative ? 'fw-current is-aside' : 'fw-current');
  };
  return [
    gutter({
      class: 'fw-numbers',
      lineMarker: (view, line) => label(view, line.from),
      lineMarkerChange: (update) => update.selectionSet || update.docChanged,
    }),
    alignWithText,
  ];
}
