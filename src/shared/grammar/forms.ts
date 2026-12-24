// Whether two words are one and the same word in two forms, such as `produce` and `produces`.
// Somebody who puts grammar right changes the form of words, and somebody who changes the words
// is writing something else.
import type { Tongue } from '../spelling/speller';

/** Words whose forms cannot be told from their letters, one word in each row, and small words that are mistaken for each other. */
const OWN_WAYS: Record<Tongue, string> = {
  en: `be am is are was were been being|have has had having|do does did done doing|go goes went gone going|can could|will would|shall should|may might
arise arose arisen|awake awoke awoken|bear bore borne|beat beaten|become became|begin began begun|bend bent|bind bound|bite bit bitten|bleed bled|blow blew blown|break broke broken|breed bred
bring brought|build built|burn burnt|buy bought|catch caught|choose chose chosen|cling clung|come came|creep crept|deal dealt|dig dug|draw drew drawn|dream dreamt|drink drank drunk
drive drove driven|eat ate eaten|fall fell fallen|feed fed|feel felt|fight fought|find found|flee fled|fling flung|fly flew flown|forbid forbade forbidden|forget forgot forgotten
forgive forgave forgiven|freeze froze frozen|get got gotten|give gave given|grind ground|grow grew grown|hang hung|hear heard|hide hid hidden|hold held|keep kept|kneel knelt|know knew known
lay laid lie lay lain|lead led|lean leant|leap leapt|learn learnt|leave left|lend lent|light lit|lose lost|make made|mean meant|meet met|mistake mistook mistaken|pay paid|prove proven
ride rode ridden|ring rang rung|rise rose risen raise raised|run ran|say said|see saw seen|seek sought|sell sold|send sent|sew sewn|shake shook shaken|shine shone|shoot shot|show shown
shrink shrank shrunk|sing sang sung|sink sank sunk|sit sat|sleep slept|slide slid|smell smelt|sow sown|speak spoke spoken|speed sped|spell spelt|spend spent|spill spilt|spin spun|spit spat
spoil spoilt|spring sprang sprung|stand stood|steal stole stolen|stick stuck|sting stung|stink stank stunk|stride strode|strike struck stricken|string strung|strive strove striven
swear swore sworn|sweep swept|swell swollen|swim swam swum|swing swung|take took taken|teach taught|tear tore torn|tell told|think thought|throw threw thrown|tread trod trodden
wake woke woken|wear wore worn|weave wove woven|weep wept|win won|wind wound|draw drew drawn|write wrote written|affect effect|lose loose|advise advice|practise practice|choose choice
man men|woman women|child children|foot feet|tooth teeth|goose geese|mouse mice|person people persons|life lives|wife wives|knife knives|half halves|leaf leaves|thief thieves|shelf shelves|wolf wolves
phenomenon phenomena|criterion criteria|medium media|datum data|analysis analyses|crisis crises|thesis theses|hypothesis hypotheses|basis bases|stimulus stimuli|index indices
good well better best|bad badly worse worst|far further farther furthest|much many more most|little less least few fewer fewest|old older elder oldest eldest
i me my mine myself|you your yours yourself yourselves you're|he him his himself|she her hers herself|it its it's itself|we us our ours ourselves|they them their theirs themselves they're
there their they're|who whom whose who's which|this that these those|a an the|than then|as like|neither either|nor or|if whether|where were|to too|one one's oneself`,
  sv: `be ber bad bett bedd bedde|binda binder band bundit bunden bundna|bita biter bet bitit biten bitna|bjuda bjuder bjöd bjudit bjuden bjudna|bli bliva blir blev blivit bliven blivna|brinna brinner brann brunnit
brista brister brast brustit|bryta bryter bröt brutit bruten brutna|bära bär bar burit buren burna|böra bör borde|dra draga drar drog dragit dragen dragna|dricka dricker drack druckit drucken|driva driver drev drivit driven drivna
dö dör dog dött död döda|falla faller föll fallit fallen fallna|fara far for farit|finna finner fann funnit funnen funna finnas finns fanns funnits|flyga flyger flög flugit|flyta flyter flöt flutit|frysa fryser frös frusit frusen
få får fick fått|försvinna försvinner försvann försvunnit försvunnen försvunna|ge giva ger gav gett givit given givna|glädja gläder gladde glatt|gripa griper grep gripit gripen gripna|gråta gråter grät gråtit
gå går gick gått|göra gör gjorde gjort gjord gjorda göras görs|ha hava har hade haft|heta heter hette hetat|hinna hinner hann hunnit|hugga hugger högg huggit|hålla håller höll hållit hållen hållna|kliva kliver klev klivit
klyva klyver klöv kluvit kluven kluvna|knyta knyter knöt knutit knuten knutna|komma kommer kom kommit kommen komna|krypa kryper kröp krupit|kunna kan kunde kunnat|le ler log lett|leva lever levde levt|lida lider led lidit
ligga ligger låg legat lägga lägger lade la lagt lagd lagda|ljuga ljuger ljög ljugit|låta låter lät låtit|njuta njuter njöt njutit|rida rider red ridit|rinna rinner rann runnit|riva river rev rivit riven rivna
se ser såg sett sedd sedda ses|sitta sitter satt suttit sätta sätter satte satts|sjunga sjunger sjöng sjungit|sjunka sjunker sjönk sjunkit sjunken|skilja skiljer skilde skilt skild skilda|skina skiner sken skinit
skjuta skjuter sköt skjutit|ska skall skola skulle|skrida skrider skred skridit|skrika skriker skrek skrikit|skriva skriver skrev skrivit skriven skrivna skrivet|skryta skryter skröt|skära skär skar skurit skuren skurna
slippa slipper slapp sluppit|slita sliter slet slitit sliten slitna|sluta sluter slöt slutit sluten slutna|slå slår slog slagit slagen slagna|smyga smyger smög smugit|smörja smörjer smorde smort|sova sover sov sovit
spinna spinner spann spunnit|springa springer sprang sprungit|sprida sprider spred spridde spridit spritt spridd spridda|sticka sticker stack stuckit stucken|stiga stiger steg stigit stigen stigna
stjäla stjäl stal stulit stulen stulna|stryka stryker strök strukit struken strukna|strida strider stred stridit|stå står stod stått|suga suger sög sugit|svika sviker svek svikit sviken svikna|svälja sväljer svalde svalt
svälta svälter svalt svultit|svära svär svor svurit|säga säger sade sa sagt sagd sagda sägas sägs|sälja säljer sålde sålt såld sålda|ta taga tar tog tagit tagen tagna|vara är var varit varande va|veta vet visste vetat
vika viker vek vikit viken vikna|vilja vill ville velat|vinna vinner vann vunnit vunnen vunna|vrida vrider vred vridit vriden vridna|välja väljer valde valt vald valda|vänja vänjer vande vant van
växa växer växte vuxit vuxen vuxna|äta äter åt ätit äten ätna|må mår mådde mått|tro tror trodde trott|bo bor bodde bott|sända sänder sände sänt
man män männen mannen|bok böcker boken böckerna|fot fötter|hand händer|natt nätter|stad städer|land länder|tand tänder|rand ränder|strand stränder|brand bränder|son söner|dotter döttrar döttrarna|mor moder mödrar
far fader fäder|bror broder bröder|gås gäss|mus möss|lus löss|bonde bönder|ledamot ledamöter|rot rötter|bot böter|kraft krafter|tång tänger|stång stänger|and änder|öga ögon ögat ögonen|öra öron örat öronen
ny nytt nya nyare nyast|fri fritt fria friare|blå blått blåa|grå grått gråa|rå rått råa|liten litet lilla små mindre minst|gammal gammalt gamla äldre äldst|god gott goda bättre bäst bra väl|dålig dåligt dåliga sämre sämst|ond värre värst|stor stort stora större störst|ung ungt unga yngre yngst
lång långt långa längre längst|låg lågt låga lägre lägst|hög högt höga högre högst|grov grövre|tung tyngre tyngst|få färre|många fler flera flest|mycket mer mera mest|nära närmare närmast
en ett den det de dem dom|jag mig min mitt mina|du dig din ditt dina|han honom hans|hon henne hennes|vi oss vår vårt våra|ni er ert era|sig|sin sitt sina hans hennes dess deras|själv självt själva|någon något några|ingen inget inga
annan annat andra|all allt alla|vilken vilket vilka vad|denna denne detta dessa|sådan sådant sådana|var vart|där dit|här hit|vem vilka som|som vilken vilket vilka|och att|än som|inne in|ute ut|uppe upp|nere ner ned|framme fram|borta bort|hemma hem|heller också även med`,
};
/** What is right both ways. It is up to whoever writes. */
const TASTE: Record<Tongue, string> = {
  en: 'upon on|until till|while whilst|among amongst|toward towards|got gotten|learnt learned|burnt burned|dreamt dreamed|spelt spelled|leant leaned|leapt leaped|spoilt spoiled|proved proven|further farther|which that|if whether|anybody anyone|somebody someone|nobody no-one|everybody everyone|program programme|programs programmes|math maths|afterward afterwards|forward forwards|backward backwards|upward upwards|downward downwards|onward onwards|inward inwards|outward outwards',
  sv: 'levat levt|bliver blir|haver har|tager tar|drager drar|giver ger|tagas tas|dragas dras|givas ges|ska skall|sade sa|lade la|mera mer|flera fler|ner ned|sedan sen|någon nån|något nåt|några nåra|sådan sån|sådant sånt|sådana såna|dom de|dom dem|giva ge|givit gett|taga ta|draga dra|bliva bli|hava ha|spred spridde|inte ej|inte icke|till åt|före innan|endast bara|förrän innan',
};
/** Now and then. A sentence by itself does not say which of them it should be. In English, `say` is there for `says` too. */
const TENSES: Record<Tongue, string> = {
  en: 'has had|have had|is was|are were|am was|do did|can could|will would|shall should|may might|say said|go went|come came|take took|get got|make made|give gave|know knew|see saw|write wrote|think thought|stand stood|sit sat|begin began|become became|break broke|bring brought|build built|choose chose|draw drew|drive drove|fall fell|feel felt|find found|grow grew|hold held|keep kept|lead led|leave left|lose lost|mean meant|meet met|run ran|send sent|show showed|speak spoke|spend spent|tell told|understand understood|win won',
  sv: 'har hade|är var|ska skulle|skall skulle|kan kunde|vill ville|blir blev|gör gjorde|får fick|går gick|kommer kom|finns fanns|ser såg|säger sade|säger sa|står stod|tar tog|ger gav|skriver skrev|vet visste|ligger låg|sitter satt|lägger lade|sätter satte|håller höll|låter lät|heter hette|bär bar|drar drog|finner fann|slår slog|driver drev',
};
/** What may stand at the end of a word, after the letters that two forms of it have in common. */
const ENDINGS: Record<Tongue, string> = {
  en: "s es 's ' d ed ing er est ly e y ies ied ier iest ily",
  sv: 'a ad ada ade ades an anas ande andet andes ar are aren arna arnas ars as ast aste at ats d da dd dda de dda dde des e en ena ens ende endet er erna ernas ers es et ets it its n na nas nde ndet ne ns or orna ornas ors r re ren rna s st sta t ta tas te tes ts tt tta',
};

/** The first rows are verbs. */
const VERBS = OWN_WAYS.sv.split(/[|\n]/).findIndex((row) => row.startsWith('man '));

const LETTERS = /[’‘´`]/g;
export const plain = (word: string): string => word.normalize('NFC').toLowerCase().replace(/\u00ad/g, '').replace(LETTERS, "'").replace(/\u2011/g, '-');

type Groups = ReadonlyMap<string, readonly number[]>;
function groups(text: string): Groups {
  const all = new Map<string, number[]>();
  for (const [i, group] of text.split(/[|\n]/).entries()) for (const word of group.split(' ')) all.set(word, [...(all.get(word) ?? []), i]);
  return all;
}
const together = (all: Groups, a: string, b: string): boolean => !!all.get(a)?.some((group) => all.get(b)?.includes(group));
const once = <T>(make: (tongue: Tongue) => T): ((tongue: Tongue) => T) => {
  const made: Partial<Record<Tongue, T>> = {};
  return (tongue) => (made[tongue] ??= make(tongue));
};
const ownWays = once((tongue) => groups(OWN_WAYS[tongue]));
const taste = once((tongue) => groups(TASTE[tongue]));
const tenses = once((tongue) => groups(TENSES[tongue]));
const endings = once((tongue) => new Set(['', ...ENDINGS[tongue].split(' ')]));

/** The same word, spelt in two ways that are both right somewhere, or with an apostrophe or a hyphen more. How a word is spelt is for the spelling to say. */
const variant = (word: string): string => plain(word).replace(/[^\p{L}\p{N}]/gu, '').replace(/(?<=\p{L}{2}[iy])z(?=e|i|a)/gu, 's').replace(/(?<=\p{L}{2})our(?=\p{L}{0,4}$)/u, 'or').replace(/(?<=\p{L}{2})re(?=s?$)/u, 'er').replace(/(?<=\p{L}{2})enc(?=es?$)/u, 'ens').replace(/(?<!\p{L}{5})[ao]e/gu, 'e').replace(/(?<=\p{L}{2})ll(?=(?:ed|ing|er|ers|ful)?$)/u, 'l');

/** Whether the two are only a matter of taste. */
export function isTaste(a: string, b: string, tongue: Tongue): boolean {
  const [one, other] = [plain(a), plain(b)];
  if (together(taste(tongue), one, other)) return true;
  // `deltaga` is `delta` in the same way as `taga` is `ta`.
  if (tongue === 'sv') for (let i = 2; i < one.length - 1 && one.slice(0, i) === other.slice(0, i); i++) if (other.length - i > 1 && together(taste(tongue), one.slice(i), other.slice(i))) return true;
  // In English, an apostrophe before the s says that something belongs to somebody.
  return variant(a) === variant(b) && !(tongue === 'en' && /'/.test(plain(a)) !== /'/.test(plain(b)));
}

/** Whether they are the same but for the time that they are about. */
export function isTense(a: string, b: string, tongue: Tongue): boolean {
  const [one, other] = [plain(a), plain(b)].sort((x, y) => Number(/(?:de|te|ed)$/.test(x)) - Number(/(?:de|te|ed)$/.test(y)));
  if (tongue === 'sv' ? /r$/.test(one) && /(?:de|te)$/.test(other) : /s$/.test(one) && /ed$/.test(other)) return true;
  const bare = (word: string) => (tongue === 'en' ? [word, word.replace(/s$/, ''), word.replace(/es$/, '')] : [word]);
  return [[one, other], [other, one]].some(([now, then]) => bare(now).some((each) => each !== then && together(tenses(tongue), each, then)));
}

/** `hatt` and `hatten`, `böcker` and `böckerna`: whether the other one is the same thing, spoken of as something that is known. */
export function isDefinite(bare: string, other: string): boolean {
  let [one, full] = [plain(bare), plain(other)];
  if (/s$/.test(one) && /s$/.test(full) && !full.startsWith(one)) [one, full] = [one.slice(0, -1), full.slice(0, -1)]; // `världs` and `världens`
  if (one.length < 3 || !full.startsWith(one)) return false;
  const rest = full.slice(one.length);
  // `rum` and `rummet`.
  if (/[mn]$/.test(one) && rest[0] === one[one.length - 1]) return /^.e[nt]$/.test(rest);
  if (rest === 'en' || rest === 'et') return true;
  if (rest === 'n') return /(?:[aeiouyåäöé]|e[lr]|or)$/.test(one);
  if (rest === 't') return /[aeiouyåäöé]$/.test(one);
  return (rest === 'na' && /r$/.test(one)) || (rest === 'a' && /en$/.test(one));
}
/** `bryta` and `brytas`: whether somebody does it, or it is done. Without knowing which words are verbs, the ones before it have to tell. */
export function isVoice(a: string, b: string, led: readonly string[]): boolean {
  const [one, other] = a.length < b.length ? [a, b] : [b, a];
  if (`${one}s` !== other) return false;
  return /(?:ade|de|te|tt|at|it)$/.test(one) || (/a$/.test(one) && led.slice(-3).some((word) => /^(?:att|och|kan|kunde|ska|skall|skulle|vill|ville|måste|bör|borde|får|fick|lär|torde|låter|lät)$/.test(word))) || ownWays('sv').get(one)?.some((row) => row < VERBS) === true;
}
/** Two forms of one of the verbs that have ways of their own, with or without something in front: `skrivit` and `skrev`, `avbrutit` and `avbröt`. */
function areVerbs(a: string, b: string): boolean {
  const rows = ownWays('sv');
  for (let i = 0; i < Math.min(a.length, b.length) - 1 && a.slice(0, i) === b.slice(0, i); i++) if (i !== 1 && rows.get(a.slice(i))?.some((row) => row < VERBS && rows.get(b.slice(i))?.includes(row))) return true;
  return false;
}
/** `skrivit` that would be `skrev`, and `kallat` that would be `kallade`. */
export function isSupine(word: string, other: string): boolean {
  const [one, now] = [plain(word), plain(other)];
  return /ts?$/.test(one) && (/(?:de|te)s?$/.test(now) ? isSame(one, now, 'sv') : !/(?:it|tt)s?$/.test(now) && areVerbs(one, now));
}

export function isSame(a: string, b: string, tongue: Tongue): boolean {
  const [one, other] = [plain(a), plain(b)];
  // `don't` and `doesn't`.
  if (tongue === 'en' && /n't$/.test(one) && /n't$/.test(other)) return isSame(one.slice(0, -3), other.slice(0, -3), 'en');
  if (one === other || together(ownWays(tongue), one, other)) return true;
  let common = 0;
  while (common < Math.min(one.length, other.length) && one[common] === other[common]) common++;
  // `förstå` and `förstod` go like `stå` and `stod`.
  for (let i = 2; i <= common; i++) if (one.length - i > 1 && other.length - i > 1 && together(ownWays(tongue), one.slice(i), other.slice(i))) return true;
  if (common < 3 || common * 2 < Math.min(one.length, other.length)) return false;
  // `stop` and `stopped`, `carry` and `carries`, `make` and `making`.
  const rest = (word: string) => [word.slice(common), ...(word[common] === one[common - 1] ? [word.slice(common + 1)] : [])];
  // `stadd` is not `stads`: what a verb ends with and what a noun ends with do not go together.
  if (tongue === 'sv' && [one, other].some((word) => /^dd?a?$/.test(word.slice(common))) && [one, other].some((word) => word.slice(common) === 's')) return false;
  return rest(one).some((ending) => endings(tongue).has(ending)) && rest(other).some((ending) => endings(tongue).has(ending));
}
