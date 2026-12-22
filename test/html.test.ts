import { describe, expect, it } from 'vitest';
import { BODY, type Slice } from '../src/shared/rich';
import { fromHtml, toHtml } from '../src/renderer/formats/html';

const show = (s: Slice) => ({ text: s.text, lines: s.lines.map((p) => (p.list ? `${p.list}${p.level ?? 0}` : p.style)), spans: s.spans.map((x) => `${x.mark}${x.value && `=${x.value}`}:${s.text.slice(x.from, x.to)}`) });

describe('clipboard', () => {
  it('goes out and comes back', () => {
    const slice: Slice = {
      text: 'Rubrik\nEtt fett och <kursivt> ord\nett\ntvå\ninuti\ntre\nslut',
      lines: [{ style: 'h2' }, BODY, { style: 'body', list: 'bullet' }, { style: 'body', list: 'bullet' }, { style: 'body', list: 'number', level: 1 }, { style: 'body', list: 'bullet' }, { style: 'body', align: 'center' }],
      spans: [{ from: 11, to: 15, mark: 'bold', value: '' }, { from: 20, to: 29, mark: 'italic', value: '' }, { from: 52, to: 56, mark: 'link', value: 'https://a.se/?a=1&b=2' }],
    };
    expect(fromHtml(toHtml(slice))).toEqual(slice);
  });
  it('reads what Google Docs writes', () => {
    const html = `<meta charset='utf-8'><b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="ltr"><span style="font-weight:400">Vanlig </span><span style="font-weight:700">fet</span><span style="font-style:italic"> kursiv</span></p><br><ul><li><p>punkt</p></li></ul></b>`;
    expect(show(fromHtml(html))).toEqual({ text: 'Vanlig fet kursiv\npunkt', lines: ['body', 'bullet0'], spans: ['bold:fet', 'italic: kursiv'] });
  });
  it('reads what Word writes', () => {
    const html = `<html><head><style>p{color:red}</style></head><body><!--StartFragment--><h1>Rubrik<o:p></o:p></h1><p class=MsoNormal><b>Fet</b> och <u>under</u>\n  struken<o:p></o:p></p><!--EndFragment--></body></html>`;
    expect(show(fromHtml(html))).toEqual({ text: 'Rubrik\nFet och under struken', lines: ['h1', 'body'], spans: ['bold:Fet', 'underline:under'] });
  });
  it('drops scripts and dangerous addresses', () => {
    expect(show(fromHtml('<p>a<script>x()</script><a href="javascript:alert(1)">b</a></p>'))).toEqual({ text: 'ab', lines: ['body'], spans: [] });
  });
  it('escapes text', () => {
    expect(toHtml({ text: '<b>&', lines: [BODY], spans: [] })).toBe('<p>&lt;b&gt;&amp;</p>');
  });
});
