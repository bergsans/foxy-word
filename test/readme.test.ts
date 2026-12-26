import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const files = ['README.md', 'CHANGELOG.md'];
/** Without what is code, where a line may begin with # as well. */
const read = (file: string) => readFileSync(file, 'utf8').replace(/^```[^]*?^```/gm, '');
/** What GitHub calls the place of a heading. */
const placeOf = (heading: string) => heading.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, '').replaceAll(' ', '-');

describe.each(files)('%s', (file) => {
  const text = read(file);
  const headings = [...text.matchAll(/^#+ (.*)$/gm)].map(([, heading]) => placeOf(heading));
  const links = [...text.matchAll(/\]\(([^)\s]+)\)/g)].map(([, to]) => to).filter((to) => !/^https?:/.test(to));
  it('leads to places that are there', () => {
    for (const to of links) {
      if (to.startsWith('#')) expect(headings, to).toContain(to.slice(1));
      else expect(existsSync(to), to).toBe(true);
    }
  });
  it('has no two headings with the same name', () => {
    expect(new Set(headings).size).toBe(headings.length);
  });
});

it('README.md has everything in its table of contents', () => {
  const text = read('README.md');
  const contents = /^## Contents\n([^]*?)^!\[/m.exec(text)![1];
  const headings = [...text.matchAll(/^###? (.*)$/gm)].map(([, heading]) => placeOf(heading)).filter((place) => place !== 'contents');
  expect([...contents.matchAll(/\(#([^)]+)\)/g)].map(([, place]) => place)).toEqual(headings);
});
