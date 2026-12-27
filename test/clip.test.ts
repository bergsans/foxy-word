import { describe, expect, it } from 'vitest';
import { asForm, asMarkdown, clipFrom, forOthers, type Clip, type Place } from '../src/renderer/formats/clip';
import { fromHtml } from '../src/renderer/formats/html';
import { BODY, type Slice } from '../src/shared/rich';

const show = (s: Slice) => ({ text: s.text, lines: s.lines.map((p) => (p.list ? `${p.list}${p.level ?? 0}` : p.level ? `${p.style}+${p.level}` : p.style)), spans: s.spans.map((x) => `${x.mark}${x.value && `=${x.value}`}:${s.text.slice(x.from, x.to)}`) });
const HERE: Place = { before: '', after: '' };
const markdown = (text: string, midway = false): Clip => ({ text, markdown: { midway } });

/** What a browser gives for a piece of a page, with the looks that every element gets. */
const LOOKS = 'style="color: rgb(0, 0, 0); font-family: Georgia; font-size: 16px; font-style: normal; font-weight: 400; white-space: normal;"';
const PAGE = {
  text: 'About hats\nA hat can be worn with a pipe[1] and with dignity.\n\nIt can also be lent to a fox.\n\nfelt\nstraw\n',
  html: `<meta charset='utf-8'><h2 ${LOOKS}>About hats</h2><p ${LOOKS}>A hat can be <em>worn</em> with a <a href="https://example.org/pipe">pipe</a><sup><a href="https://example.org/hat#cite_note-1">[1]</a></sup> and with <strong style="font-weight: 700;">dignity</strong>.</p><p ${LOOKS}>It can also be lent to a fox.</p><ul ${LOOKS}><li>felt</li><li>straw</li></ul><br class="Apple-interchange-newline">`,
};

describe('from another program', () => {
  it('a piece of a web page becomes formatted text, or Markdown', () => {
    const clip = clipFrom(PAGE);
    expect(show(asForm(clip)!)).toEqual({
      text: 'About hats\nA hat can be worn with a pipe[1] and with dignity.\nIt can also be lent to a fox.\nfelt\nstraw',
      lines: ['h2', 'body', 'body', 'bullet0', 'bullet0'], spans: ['italic:worn', 'link=https://example.org/pipe:pipe', 'bold:dignity'],
    });
    expect(asMarkdown(clip, HERE)).toBe('## About hats\n\nA hat can be *worn* with a [pipe](https://example.org/pipe)[1] and with **dignity**.\n\nIt can also be lent to a fox.\n\n- felt\n- straw');
  });
  it('a paragraph marked with three clicks does not bring the line breaks after it', () => {
    const plain = clipFrom({ text: 'It can also be lent to a fox.\n\n', html: `<meta charset='utf-8'><p ${LOOKS}>It can also be lent to a fox.</p><br class="Apple-interchange-newline">` });
    expect(plain).toEqual({ text: 'It can also be lent to a fox.' });
    const formed = clipFrom({ text: 'A fox in a hat.\n\n', html: `<p ${LOOKS}>A <b>fox</b> in a hat.</p><br class="Apple-interchange-newline">` });
    expect([formed.text, asMarkdown(formed, HERE)]).toEqual(['A fox in a hat.', 'A **fox** in a hat.']);
  });
  it('text without form is what the other program wrote', () => {
    expect(clipFrom({ text: 'line\r\nline\u200b two\r\n' })).toEqual({ text: 'line\nline two\n', apart: true });
    // On a Mac there are programs that give the same thing twice.
    expect(clipFrom({ text: 'a <b> c', html: 'a <b> c' })).toEqual({ text: 'a <b> c' });
    expect(clipFrom({ text: 'the fox ', html: '<span>the fox&nbsp;</span>' })).toEqual({ text: 'the fox ' });
  });
  it('a space at the edge comes along', () => {
    const clip = clipFrom({ text: ' and the hat ', html: '<span>&nbsp;and the&nbsp;</span><i>hat</i><span>&nbsp;</span>' });
    expect(show(asForm(clip)!)).toEqual({ text: ' and the hat ', lines: [], spans: ['italic:hat'] });
    expect(asMarkdown(clip, { before: 'the fox', after: 'too' })).toBe(' and the *hat* ');
  });
  it('programs stay as they are', () => {
    const text = 'const hat = true;\n  if (hat) wear();';
    const editor = `<meta charset='utf-8'><div style="color: #d4d4d4;background-color: #1e1e1e;font-family: Menlo, Monaco, 'Courier New', monospace;font-weight: normal;font-size: 12px;line-height: 18px;white-space: pre;"><div><span style="font-style: italic;">const</span> hat = true;</div><div>  if (hat) wear();</div></div>`;
    expect(clipFrom({ text, html: editor })).toEqual({ text, apart: true });
    const terminal = '<html><head><style type="text/css">\np.p1 {margin: 0.0px 0.0px 0.0px 0.0px; font: 11.0px Menlo; color: #000000}\nspan.s1 {font-variant-ligatures: no-common-ligatures}\n</style></head><body><p class="p1"><span class="s1"><b>const</b> hat = true;</span></p><p class="p1"><span class="s1"><span class="Apple-converted-space">  </span>if (hat) wear();</span></p></body></html>';
    expect(clipFrom({ text, html: terminal })).toEqual({ text, apart: true });
    const page = clipFrom({ text, html: '<pre><code><b>const</b> hat = true;\n  if (hat) wear();</code></pre>' });
    expect(asMarkdown(page, HERE)).toBe(text);
    expect(show(asForm(page)!).lines).toEqual(['code', 'code']);
  });
  it('paragraphs without form do not run together', () => {
    const long = 'A fox that has borrowed a hat gives it back when it is asked to, and sometimes a little before that.';
    const word = clipFrom({ text: `${long}\r${long}`, html: `<p class=MsoNormal>${long}<o:p></o:p></p><p class=MsoNormal>${long}</p>` });
    expect(asMarkdown(word, HERE)).toBe(`${long}\n\n${long}`);
    // Short lines may well be lines.
    const lines = clipFrom({ text: 'hat\rpipe', html: '<p>hat</p><p>pipe</p>' });
    expect(asMarkdown(lines, HERE)).toBe('hat\npipe');
    expect(asForm(lines)).toBeUndefined();
    // The empty lines between the paragraphs of a page are not paragraphs.
    expect(asForm(clipFrom({ text: 'hat\n\npipe', html: '<p>hat</p><p>pipe</p>' }))!.text).toBe('hat\npipe');
  });
  it('an address stays one', () => {
    const clip = clipFrom({ text: 'https://example.org/', html: '<a href="https://example.org/">https://example.org/</a>' });
    expect(asMarkdown(clip, HERE)).toBe('https://example.org/');
    expect(show(asForm(clip)!).spans).toEqual(['link=https://example.org/:https://example.org/']);
  });
});

describe('Markdown for the place where it is put', () => {
  const heading = clipFrom({ text: 'About hats', html: '<h2>About hats</h2>' });
  const two = clipFrom({ text: 'About hats\nA fox.', html: '<h2>About hats</h2><p>A <b>fox</b>.</p>' });
  it('a heading is one on a line of its own, and words among other words', () => {
    expect(asMarkdown(heading, HERE)).toBe('## About hats');
    expect(asMarkdown(heading, { before: 'Read more: ', after: '' })).toBe('About hats');
    expect(asMarkdown(heading, { before: '- ', after: '' })).toBe('About hats');
  });
  it('what begins with a heading begins on a line of its own', () => {
    expect(asMarkdown(two, { before: 'Text', after: 'more' })).toBe('\n\n## About hats\n\nA **fox**.');
    expect(asMarkdown(two, HERE)).toBe('## About hats\n\nA **fox**.');
  });
  it('a whole paragraph stays one, but not in the place of a word', () => {
    const whole: Clip = { text: 'About hats\n', form: { text: 'About hats', lines: [{ style: 'h2' }], spans: [], objects: {} } };
    expect(asMarkdown(whole, { before: 'Text ', after: 'more' })).toBe('\n\n## About hats\n\n');
    expect(asMarkdown(whole, { before: '', after: 'more' })).toBe('## About hats\n\n');
    expect(asMarkdown(whole, { before: 'Text ', after: ' more', inside: true })).toBe('About hats');
  });
  it('whole lines keep an empty line between themselves and their neighbours', () => {
    expect(asMarkdown(two, { before: 'above', after: 'below', lines: true })).toBe('\n## About hats\n\nA **fox**.\n\n');
    expect(asMarkdown(two, { before: '', after: '', lines: true })).toBe('## About hats\n\nA **fox**.\n');
  });
  it('paragraphs without form do so too, but not lines, and not what is Markdown already', () => {
    const paragraphs = clipFrom({ text: 'one\n\ntwo\n' });
    expect(asMarkdown(paragraphs, { before: 'above', after: 'below', lines: true })).toBe('\none\n\ntwo\n\n');
    expect(asMarkdown(paragraphs, { before: 'Text', after: '' })).toBe('one\n\ntwo\n');
    expect(asMarkdown(clipFrom({ text: 'one\ntwo' }), { before: 'above', after: 'below', lines: true })).toBe('one\ntwo');
    expect(asMarkdown(markdown('one\n\ntwo\n'), { before: 'above', after: 'below', lines: true })).toBe('one\n\ntwo\n');
  });
  it('signs that would mean something get a backslash, but not a number in the middle of a line', () => {
    const clip = clipFrom({ text: '1. a *b* c', html: '<p>1. <b>a</b> *b* c</p>' });
    expect(asMarkdown(clip, HERE)).toBe('1\\. **a** \\*b\\* c');
    expect(asMarkdown(clip, { before: 'no ', after: '' })).toBe('1. **a** \\*b\\* c');
  });
});

describe('to another program', () => {
  it('Markdown brings what it looks like', () => {
    expect(forOthers(markdown('A **fox** in a *hat*'))).toEqual({ text: 'A **fox** in a *hat*', html: expect.stringMatching(/>A <b>fox<\/b> in a <i>hat<\/i>$/) });
    expect(forOthers(markdown('## About\n\nA **fox**.\n')).html).toMatch(/><h2>About<\/h2><p>A <b>fox<\/b>\.<\/p>$/);
    expect(forOthers(markdown('one paragraph\n\nand another')).html).toMatch(/><p>one paragraph<\/p><p>and another<\/p>$/);
  });
  it('words without form are only words', () => {
    expect(forOthers(markdown('a fox'))).toEqual({ text: 'a fox' });
    expect(forOthers({ text: '# not a heading in a program' })).toEqual({ text: '# not a heading in a program' });
  });
  it('a number in the middle of a line does not begin a list', () => {
    expect(forOthers(markdown('1977. Then came the fox', true))).toEqual({ text: '1977. Then came the fox' });
    expect(forOthers(markdown('2. *Then* came', true)).html).toMatch(/>2\. <i>Then<\/i> came$/);
    expect(forOthers(markdown('_Then_ came', true)).html).toMatch(/><i>Then<\/i> came$/);
  });
  it('a part of a paragraph does not become a paragraph of its own', () => {
    const form = { text: 'a fox', lines: [], spans: [{ from: 2, to: 5, mark: 'bold' as const, value: '' }], objects: {} };
    expect(forOthers({ text: 'a fox', form })).toEqual({ text: 'a fox', html: 'a <b>fox</b>' });
    expect(forOthers({ text: 'a fox\n', form: { ...form, lines: [BODY] } }).html).toBe('<p>a <b>fox</b></p>');
  });
  it('is known when it comes back', () => {
    const out = forOthers(markdown('A **fox**.[^1]\n\n[^1]: *Really*.'));
    const back = clipFrom({ text: out.text, html: `<meta charset='utf-8'>${out.html}` });
    expect(back.markdown).toBeTruthy();
    expect(asMarkdown(back, HERE)).toBe('A **fox**.[^1]\n\n[^1]: *Really*.');
    expect(Object.values(asForm(back)!.objects).map(({ note }) => note?.text)).toEqual(['Really.']);
  });
});

describe('HTML from a word processor', () => {
  const item = (level: number, sign: string, text: string) => `<p class=MsoListParagraph style='text-indent:-18.0pt;mso-list:l0 level${level} lfo1'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>${sign}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp; </span></span></span><![endif]>${text}<o:p></o:p></p>`;
  it('lists in Word are paragraphs with a sign', () => {
    expect(show(fromHtml(`<p class=MsoTitle>Hats</p>${item(1, '·', 'felt')}${item(2, 'o', 'grey')}${item(1, '1.', 'first')}<p class=MsoNormal><o:p>&nbsp;</o:p></p><p class=MsoNormal>End</p>`)))
      .toEqual({ text: 'Hats\nfelt\ngrey\nfirst\nEnd', lines: ['title', 'bullet0', 'bullet1', 'number0', 'body'], spans: [] });
  });
  it('spaces that cannot be broken stay beside numbers only', () => {
    expect(fromHtml('<p>10&nbsp;000 foxes&nbsp;in &nbsp;hats, p.&nbsp;12</p>').text).toBe('10\u00a0000 foxes in hats, p.\u00a012');
  });
  it('kept spaces and lines are kept, and two line breaks make a paragraph', () => {
    expect(show(fromHtml('<span style="white-space:pre-wrap;">a  fox\nin a hat\n\nand a pipe</span>'))).toEqual({ text: 'a  fox\nin a hat\nand a pipe', lines: ['body', 'body', 'body'], spans: [] });
    expect(fromHtml('<p>one<br>two<br><br>three<br></p>').text).toBe('one\u2028two\nthree');
    expect(show(fromHtml('<pre>a\n\n  b<br>c</pre>'))).toEqual({ text: 'a\n\n  b\nc', lines: ['code', 'code', 'code', 'code'], spans: [] });
  });
  it('every line is a line, unless it is a part of a paragraph', () => {
    const text = 'The Possibility Hat\nA fox wore it.\nThe badger did not.';
    const mail = (between: string) => `<div dir="auto">The Possibility Hat${between}A <i>fox</i> wore it.${between}The badger did not.</div>`;
    for (const between of ['<br>', '<br><br>', '<br>\u200b<br>', '<br><span>&nbsp;</span><br>', '\u2028', '\u2028\u2028', '\u2029']) expect([between, fromHtml(mail(between)).text]).toEqual([between, text]);
    // Also when there is a paragraph around it, if there is an empty row between them.
    const page = (between: string) => mail(between).replace('<div dir="auto">', '<p>').replace('</div>', '</p>');
    for (const between of ['<br><br>', '<br>\ufeff<br><br>', '\u2028\u2028\u2028']) expect([between, fromHtml(page(between)).text]).toEqual([between, text]);
    expect(fromHtml(page('\u2028')).text).toBe(text.replaceAll('\n', '\u2028'));
    expect(show(fromHtml('<h2>Hats<br>and pipes</h2>'))).toEqual({ text: 'Hats\u2028and pipes', lines: ['h2'], spans: [] });
    // A poem that is quoted is one paragraph, and a mail is not.
    expect(fromHtml('<blockquote>Hats<br>and pipes</blockquote>').text).toBe('Hats\u2028and pipes');
    expect(fromHtml('<blockquote><div dir="ltr">Hello!<br>Where is my hat?</div></blockquote>')).toMatchObject({ text: 'Hello!\nWhere is my hat?', lines: [{ style: 'quote' }, { style: 'quote' }] });
    expect(fromHtml('<ul><li><div>Hats<br>and pipes</div></li></ul>').text).toBe('Hats\u2028and pipes');
    // A row in a table is a line, whatever there is in it.
    expect(fromHtml('<table><tr><td>A<br>fox<br></td><td>a hat</td></tr><tr><td>A badger</td><td><br></td></tr></table>').text).toBe('A fox\ta hat\nA badger\t');
  });
  it('the second paragraph of an item stands as far in as the first', () => {
    expect(show(fromHtml('<ul><li><p>felt</p><p>or wool</p><ul><li>grey</li></ul></li><li><h3>Straw</h3><p>for summer</p></li></ul>')))
      .toEqual({ text: 'felt\nor wool\ngrey\nStraw\nfor summer', lines: ['bullet0', 'body+1', 'bullet1', 'h3', 'body'], spans: [] });
  });
  it('a row of a table is a line, whatever is in its cells', () => {
    expect(fromHtml('<table><tr><td></td><td><p>hat</p></td></tr><tr><td><p>fox</p><p>red</p></td><td>yes</td></tr></table>').text).toBe('\that\nfox red\tyes');
  });
  it('numbers that lead to a note on the page lose only the way there', () => {
    expect(show(fromHtml('<p>A fox<sup><a href="https://a.se/#n1">1</a></sup> in a hat<a href="https://a.se/#n2"><sup>2</sup></a>. m<sup>2</sup></p>')))
      .toEqual({ text: 'A fox1 in a hat2. m2', lines: ['body'], spans: ['sup:1', 'sup:2', 'sup:2'] });
  });
});
