// Formulas are written as in LaTeX, between dollar signs. Prices are not formulas, even when
// there are two of them on a line.

const INSIDE = String.raw`(?=[^\s$])(?:\\.|[^\\$])*?(?<=\S)`;
/** `$x^2$` in a line, and `$$x^2$$` on a line of its own. */
const PATTERN = String.raw`\$\$${INSIDE}\$\$|(?<![\\\p{L}\p{N}])\$${INSIDE}\$(?![\p{L}\p{N}])`;
const FORMULA = new RegExp(PATTERN, 'u');
const HERE = new RegExp(PATTERN, 'uy');

/** The formula that begins at this place in the text. */
export function formulaAt(text: string, at: number): string | undefined {
  HERE.lastIndex = at;
  const whole = HERE.exec(text)?.[0];
  return whole && isFormula(whole.replace(/^\$+|\$+$/g, '')) ? whole : undefined;
}

/** Cuts a text into what is written and what is a formula. */
export function cutFormulas(text: string): { text: string; formula: boolean }[] {
  const out: { text: string; formula: boolean }[] = [];
  let rest = text;
  let before = '';
  for (let found = FORMULA.exec(rest); found; found = FORMULA.exec(rest)) {
    const [whole] = found;
    const inside = whole.replace(/^\$+|\$+$/g, '');
    if (isFormula(inside)) {
      out.push({ text: before + rest.slice(0, found.index), formula: false }, { text: whole, formula: true });
      before = '';
      rest = rest.slice(found.index + whole.length);
    } else {
      // The first sign means money, but the next one may mean something else.
      before += rest.slice(0, found.index + 1);
      rest = rest.slice(found.index + 1);
    }
  }
  out.push({ text: before + rest, formula: false });
  return out.filter((part) => part.text);
}

function isFormula(inside: string): boolean {
  if (/\s/.test(inside) && !/[\\^_={}<>+]/.test(inside)) return false;
  let depth = 0;
  for (const [char] of inside.matchAll(/\\.|[{}]/g)) if ((depth += char === '{' ? 1 : char === '}' ? -1 : 0) < 0) return false;
  return depth === 0;
}
