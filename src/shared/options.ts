// Every setting in Foxy Word. The same table drives `:set` on the command line,
// the foxyrc file and the settings dialog, so a setting only has to be added here.

export interface Settings {
  theme: 'auto' | 'acme' | 'ember' | 'slate';
  docfont: string;
  mdfont: string;
  fontsize: number;
  lineheight: number;
  linewidth: number;
  number: boolean;
  relativenumber: boolean;
  cursorline: boolean;
  quiet: boolean;
  focus: 'off' | 'paragraph' | 'sentence';
  typewriter: boolean;
  conceal: boolean;
  paragraphs: 'indent' | 'space';
  typography: boolean;
  quotes: 'sv' | 'en';
  spell: boolean;
  autosave: boolean;
  displaylines: boolean;
  clipboard: 'unnamed' | 'off';
  ignorecase: boolean;
  smartcase: boolean;
  swedishkeys: boolean;
  clickinsert: boolean;
  capslock: 'escape' | 'normal';
  clock: boolean;
  fullscreen: boolean;
  fox: boolean;
  model: string;
  shell: string;
  formatprg: string;
  aftersave: string;
}

export type OptionName = keyof Settings;
export type OptionValue = string | number | boolean;
export type Group = 'Utseende' | 'Skrivande' | 'Tangenter' | 'Räven' | 'Skript';

interface Common {
  name: OptionName;
  /** Short names, as in Vim. */
  aliases?: string[];
  /** What the settings dialog calls it. */
  label: string;
  /** One sentence for the settings dialog and for the fox. */
  help: string;
  group: Group;
}
export type OptionDef = Common &
  (
    | { type: 'bool'; default: boolean }
    | { type: 'number'; default: number; min: number; max: number; step: number }
    | { type: 'choice'; default: string; choices: [value: string, label: string][] }
    | { type: 'text'; default: string; placeholder?: string; font?: boolean }
  );

export const OPTIONS: OptionDef[] = [
  {
    name: 'theme', aliases: ['colorscheme', 'colo'], type: 'choice', default: 'auto', group: 'Utseende',
    label: 'Tema', help: 'Acme är ljusgult som i Plan 9, glöd är varmt och mörkt, skiffer är blågrått. Följ datorn växlar mellan acme och glöd.',
    choices: [['auto', 'Följ datorn'], ['acme', 'Acme'], ['ember', 'Glöd'], ['slate', 'Skiffer']],
  },
  {
    name: 'docfont', type: 'text', default: 'ET Book', font: true, group: 'Utseende',
    label: 'Typsnitt för nya DOC', help: 'Typsnittet som nya Word-dokument börjar med.',
  },
  {
    name: 'mdfont', type: 'text', default: 'Go Mono', font: true, group: 'Utseende',
    label: 'Typsnitt för MD', help: 'Typsnittet som Markdown-filer visas med. Det sparas inte i filen.',
  },
  {
    name: 'fontsize', aliases: ['fs'], type: 'number', default: 19, min: 11, max: 44, step: 1, group: 'Utseende',
    label: 'Textstorlek på skärmen', help: 'Hur stor brödtexten visas, i bildpunkter. Ändrar inte dokumentet.',
  },
  {
    name: 'lineheight', aliases: ['lh'], type: 'number', default: 1.6, min: 1.1, max: 2.4, step: 0.05, group: 'Utseende',
    label: 'Radavstånd', help: 'Avståndet mellan raderna på skärmen.',
  },
  {
    name: 'linewidth', aliases: ['lw'], type: 'number', default: 66, min: 36, max: 140, step: 2, group: 'Utseende',
    label: 'Radlängd', help: 'Ungefär hur många tecken som får plats på en rad innan den bryts på skärmen.',
  },
  {
    name: 'number', aliases: ['nu'], type: 'bool', default: true, group: 'Utseende',
    label: 'Radnummer', help: 'Visar radens nummer i marginalen.',
  },
  {
    name: 'relativenumber', aliases: ['rnu'], type: 'bool', default: true, group: 'Utseende',
    label: 'Relativa radnummer', help: 'Räknar raderna från markören, så att du ser direkt att 5j går fem rader ned.',
  },
  {
    name: 'cursorline', aliases: ['cul'], type: 'bool', default: true, group: 'Utseende',
    label: 'Band på raden', help: 'Ett genomskinligt band visar raden du står på.',
  },
  {
    name: 'clock', type: 'bool', default: true, group: 'Utseende',
    label: 'Klocka', help: 'Visar klockan i statusraden, bra i helskärm.',
  },
  {
    name: 'fullscreen', aliases: ['fu'], type: 'bool', default: true, group: 'Utseende',
    label: 'Helskärm', help: 'Programmet startar i helskärm. F11 växlar tillfälligt.',
  },
  {
    name: 'quiet', type: 'bool', default: true, group: 'Skrivande',
    label: 'Göm allt medan jag skriver', help: 'I skrivläge syns bara texten. Radnummer och statusrad kommer tillbaka i normalläge.',
  },
  {
    name: 'focus', type: 'choice', default: 'off', group: 'Skrivande',
    label: 'Fokus', help: 'Tonar ned allt utom stycket eller meningen du är i.',
    choices: [['off', 'Av'], ['paragraph', 'Stycke'], ['sentence', 'Mening']],
  },
  {
    name: 'typewriter', aliases: ['tws'], type: 'bool', default: false, group: 'Skrivande',
    label: 'Håll raden i mitten', help: 'Raden du skriver på stannar mitt på skärmen, som på en skrivmaskin.',
  },
  {
    name: 'paragraphs', aliases: ['para'], type: 'choice', default: 'indent', group: 'Skrivande',
    label: 'Styckeindelning i nya DOC', help: 'Nya stycken får indrag som i en bok, eller blankrad som i ett brev.',
    choices: [['indent', 'Indrag'], ['space', 'Blankrad']],
  },
  {
    name: 'typography', aliases: ['typo'], type: 'bool', default: true, group: 'Skrivande',
    label: 'Snygga tecken', help: 'Raka citattecken, -- och ... blir typografiska medan du skriver. Backsteg direkt efter tar tillbaka det.',
  },
  {
    name: 'quotes', type: 'choice', default: 'sv', group: 'Skrivande',
    label: 'Citattecken', help: 'Svenska citattecken ser likadana ut på båda sidor, engelska gör det inte.',
    choices: [['sv', '”svenska”'], ['en', '“engelska”']],
  },
  {
    name: 'conceal', type: 'bool', default: true, group: 'Skrivande',
    label: 'Göm Markdown-tecken', help: 'Stjärnor och nummertecken syns bara på raden där markören är.',
  },
  {
    name: 'spell', type: 'bool', default: false, group: 'Skrivande',
    label: 'Stavningskontroll', help: 'Stryker under felstavade ord. Högerklicka på ordet för förslag. På Windows och Linux hämtas ordlistan från nätet första gången.',
  },
  {
    name: 'autosave', aliases: ['aw'], type: 'bool', default: false, group: 'Skrivande',
    label: 'Spara automatiskt', help: 'Sparar filen någon sekund efter att du slutat skriva. Osparad text finns alltid kvar som utkast.',
  },
  {
    name: 'displaylines', type: 'bool', default: true, group: 'Tangenter',
    label: 'j och k följer raderna på skärmen', help: 'Utan siffra går j och k en synlig rad i taget. Med siffra, som 5j, räknas hela stycken.',
  },
  {
    name: 'swedishkeys', aliases: ['swe'], type: 'bool', default: true, group: 'Tangenter',
    label: 'Svenska tangenter', help: 'I normalläge går ö och ä till förra och nästa stycke, och Ö och Ä till förra och nästa mening. Slipper Alt på svenskt tangentbord.',
  },
  {
    name: 'clickinsert', aliases: ['ci'], type: 'bool', default: true, group: 'Tangenter',
    label: 'Klick går till skrivläge', help: 'Klicka i texten och skriv. Drar du över text hamnar du i stället i visuellt läge.',
  },
  {
    name: 'capslock', type: 'choice', default: 'escape', group: 'Tangenter',
    label: 'Caps Lock', help: 'Som Esc tar den dig tillbaka till normalläge, och bokstäverna förblir små. Gäller bara i Foxy Word.',
    choices: [['escape', 'Esc'], ['normal', 'Caps Lock']],
  },
  {
    name: 'clipboard', aliases: ['cb'], type: 'choice', default: 'unnamed', group: 'Tangenter',
    label: 'Samma urklipp som datorn', help: 'Det du kopierar och klipper ut går att klistra in i andra program, och det som ligger i datorns urklipp är det som p klistrar in.',
    choices: [['unnamed', 'På'], ['off', 'Av']],
  },
  {
    name: 'ignorecase', aliases: ['ic'], type: 'bool', default: true, group: 'Tangenter',
    label: 'Sök utan att skilja på stora och små bokstäver', help: 'Gäller sökning med / och ?.',
  },
  {
    name: 'smartcase', aliases: ['scs'], type: 'bool', default: true, group: 'Tangenter',
    label: '… om jag inte skriver en stor bokstav', help: 'En versal i sökordet gör att stora och små bokstäver skiljs åt.',
  },
  {
    name: 'fox', type: 'bool', default: true, group: 'Räven',
    label: 'Visa räven', help: 'Räven sitter nere till höger och blundar medan du skriver. Han går att fråga med F1 även när han är gömd.',
  },
  {
    name: 'model', type: 'text', default: 'gemma-4-e2b', group: 'Räven', placeholder: 'gemma-4-e2b',
    label: 'Språkmodell', help: 'gemma-4-e2b, gemma-4-e4b, sökvägen till en GGUF-fil, ollama:namn eller adressen till en egen server.',
  },
  {
    name: 'formatprg', aliases: ['fp'], type: 'text', default: '', group: 'Skript', placeholder: 'prettier --parser markdown',
    label: 'Kommando för gq', help: 'Texten skickas genom det här kommandot när du formaterar med gq. Tomt betyder att gq bryter raderna.',
  },
  {
    name: 'aftersave', type: 'text', default: '', group: 'Skript', placeholder: 'mitt-skript.sh',
    label: 'Kör efter att jag sparat', help: 'Ett skript ur skriptmappen eller ett kommando. Får filens sökväg som första argument.',
  },
  {
    name: 'shell', aliases: ['sh'], type: 'text', default: '', group: 'Skript', placeholder: 'datorns vanliga skal',
    label: 'Skal', help: 'Programmet som kör kommandon och skript, till exempel /bin/zsh.',
  },
];

const byName = new Map<string, OptionDef>();
for (const option of OPTIONS) {
  byName.set(option.name, option);
  for (const alias of option.aliases ?? []) byName.set(alias, option);
}

export const findOption = (name: string): OptionDef | undefined => byName.get(name.toLowerCase());

export const defaults = (): Settings =>
  Object.fromEntries(OPTIONS.map((o) => [o.name, o.default])) as unknown as Settings;

export type SetResult =
  | { kind: 'change'; name: OptionName; value: OptionValue }
  | { kind: 'show'; name: OptionName }
  | { kind: 'error'; message: string }
  /** Not one of ours. The Vim engine has a few options of its own. */
  | { kind: 'unknown'; name: string };

/** Splits the arguments of `:set` on spaces, minding quotes and backslashes. */
export function splitArgs(line: string): string[] {
  const out: string[] = [];
  let current = '';
  let quote = '';
  let started = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '\\' && i + 1 < line.length && /[\s"'\\]/.test(line[i + 1])) {
      current += line[++i];
      started = true;
    } else if (quote) {
      if (ch === quote) quote = '';
      else current += ch;
    } else if ((ch === '"' || ch === "'") && (!started || current.endsWith('='))) {
      quote = ch;
      started = true;
    } else if (/\s/.test(ch)) {
      if (started) out.push(current);
      current = '';
      started = false;
    } else {
      current += ch;
      started = true;
    }
  }
  if (started) out.push(current);
  return out;
}

/** Reads one argument of `:set`: `name`, `noname`, `name!`, `name?`, `name=value`, `name&`. */
export function readSet(arg: string, settings: Settings): SetResult {
  const match = /^([\p{L}]+)(?:([!?&])|([+-]?)[=:](.*))?$/su.exec(arg);
  if (!match) return { kind: 'error', message: `Förstår inte ”${arg}”` };
  const [, word, mark, sign, raw] = match;

  let option = findOption(word);
  let negated = false;
  if (!option && /^no/i.test(word)) {
    option = findOption(word.slice(2));
    negated = option?.type === 'bool';
    if (option && !negated) return { kind: 'error', message: `${option.name} går inte att slå av med ”no”` };
  }
  if (!option) return { kind: 'unknown', name: word };
  const { name } = option;

  if (mark === '?') return { kind: 'show', name };
  if (mark === '&') return { kind: 'change', name, value: option.default };

  if (option.type === 'bool') {
    if (raw !== undefined) {
      const value = { on: true, true: true, '1': true, på: true, off: false, false: false, '0': false, av: false }[raw.toLowerCase()];
      return value === undefined
        ? { kind: 'error', message: `${name} är på eller av: skriv ${name} eller no${name}` }
        : { kind: 'change', name, value };
    }
    return { kind: 'change', name, value: mark === '!' ? !settings[name] : !negated };
  }
  if (raw === undefined) return { kind: 'show', name };

  if (option.type === 'number') {
    const amount = Number(raw.replace(',', '.'));
    if (raw.trim() === '' || Number.isNaN(amount)) return { kind: 'error', message: `${name} ska vara ett tal` };
    const base = settings[name] as number;
    const value = sign === '+' ? base + amount : sign === '-' ? base - amount : amount;
    if (value < option.min || value > option.max)
      return { kind: 'error', message: `${name} kan vara mellan ${option.min} och ${option.max}` };
    return { kind: 'change', name, value: Math.round(value * 100) / 100 };
  }
  if (option.type === 'choice') {
    const wanted = raw.toLowerCase();
    const choice = option.choices.find(([value, label]) => value === wanted || label.toLowerCase() === wanted);
    return choice
      ? { kind: 'change', name, value: choice[0] }
      : { kind: 'error', message: `${name} kan vara ${option.choices.map(([value]) => value).join(', ')}` };
  }
  return { kind: 'change', name, value: raw.trim() };
}

/** Writes a setting the way it is typed after `:set`. */
export function writeSet(name: OptionName, value: OptionValue): string {
  if (typeof value === 'boolean') return value ? name : `no${name}`;
  const text = String(value);
  return `${name}=${/[\s"'\\]/.test(text) ? `"${text.replace(/["\\]/g, '\\$&')}"` : text}`;
}
