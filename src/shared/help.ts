// Everything the fox knows. He never writes anything himself: the language model only
// gets to point at entries in this list, or put together a Vim command from the tables
// at the end, and the program shows the text that stands here. That is what makes it
// impossible to talk him into anything else.

export interface HelpEntry {
  id: string;
  title: string;
  /** Different ways to do it, written as in Vim. `<Mod-b>` is Cmd+B on a Mac and Ctrl+B elsewhere. */
  keys: string[];
  /** One or two sentences more, when the title is not enough. */
  more?: string;
  /** Other words people might use. */
  words?: string;
  group: HelpGroup;
  only?: 'md' | 'docx';
}
export type HelpGroup =
  | 'Komma igång' | 'Lägen' | 'Flytta markören' | 'Ändra text' | 'Markera' | 'Formatera' | 'Stycken' | 'Sök och ersätt'
  | 'Filer' | 'Utseende' | 'Skript' | 'Räven';

export const GROUPS: HelpGroup[] = [
  'Komma igång', 'Lägen', 'Flytta markören', 'Ändra text', 'Markera', 'Formatera', 'Stycken', 'Sök och ersätt', 'Filer', 'Utseende', 'Skript', 'Räven',
];

export const HELP: HelpEntry[] = [
  // ---------------------------------------------------------------- Komma igång
  { id: 'start', group: 'Komma igång', title: 'Så fungerar det i korthet', keys: ['i', '<Esc>', ':w<CR>'], more: 'Tryck i för att skriva och Esc när du är klar. I normalläge är tangenterna kommandon: de flyttar markören, raderar och formaterar. :w sparar.', words: 'börja nybörjare hur funkar vim lära grunder skriva kan inte skriva inget händer' },
  { id: 'menu', group: 'Komma igång', title: 'Öppna menyn', keys: ['<Space>', '<Mod-k>'], more: 'Mellanslag i normalläge öppnar menyn högst upp. Bokstaven framför varje ord är genvägen. Med musen klickar du på rutan uppe till vänster.', words: 'hamburgarmeny knappar verktygsfält var finns knapparna genvägar kommandon mus' },
  { id: 'grammar', group: 'Komma igång', title: 'Vims grammatik: verb och sedan mål', keys: ['dap', 'ciw', 'yis'], more: 'Först vad du vill göra (d radera, c byta ut, y kopiera), sedan med vad (iw ord, is mening, ap stycke). Lär du dig ett nytt verb fungerar det med alla mål du redan kan.', words: 'kombinera operator rörelse textobjekt hur hänger det ihop logik språk' },
  { id: 'count', group: 'Komma igång', title: 'Göra något flera gånger', keys: ['3dd', '5j', '2dw'], more: 'Skriv en siffra före kommandot. De relativa radnumren i marginalen visar vilken siffra du behöver.', words: 'antal upprepa siffra många rader nummer' },
  { id: 'repeat', group: 'Komma igång', title: 'Göra om det senaste', keys: ['.'], more: 'Punkten upprepar din senaste ändring på ett nytt ställe, även formatering.', words: 'upprepa samma igen repetera punkt en gång till' },
  { id: 'undo', group: 'Komma igång', title: 'Ångra', keys: ['u', '<Mod-z>'], more: 'Fungerar även för formatering.', words: 'ångra tillbaka misstag fel återställ backa' },
  { id: 'redo', group: 'Komma igång', title: 'Göra om det du ångrat', keys: ['<C-r>', '<Mod-S-z>'], words: 'gör om redo ångra ångringen framåt' },
  { id: 'commandline', group: 'Komma igång', title: 'Skriva ett kommando', keys: [':'], more: 'Kolon öppnar kommandoraden längst ned. Retur kör kommandot, Esc stänger, och pil upp tar fram det förra.', words: 'kolon kommandorad ex kommando' },
  { id: 'cancel', group: 'Komma igång', title: 'Avbryta ett halvt kommando', keys: ['<Esc>'], more: 'Esc tar dig alltid tillbaka till normalläge. Tryck hellre en gång för mycket än en för lite.', words: 'fastnat avbryt hjälp konstigt läge kommer inte ut stäng' },
  { id: 'swedish', group: 'Komma igång', title: 'Svenska tangenter', keys: ['ö', 'ä', 'Ö', 'Ä'], more: 'I normalläge går ö till stycket ovanför och ä till stycket under. Med Skift går de en mening i taget. Slå av med :set noswedishkeys.', words: 'svenskt tangentbord å ä ö hakparentes klammer mac layout' },

  // ---------------------------------------------------------------- Lägen
  { id: 'insert', group: 'Lägen', title: 'Börja skriva vid markören', keys: ['i', 'a'], more: 'i skriver före tecknet du står på, a skriver efter det. Du kan också klicka i texten: då hamnar du i skrivläge precis där.', words: 'skrivläge insert infoga skriva text mata in' },
  { id: 'insert-ends', group: 'Lägen', title: 'Skriva först eller sist på raden', keys: ['I', 'A'], more: 'I hoppar till radens början och A till slutet, och båda börjar skriva.', words: 'början slutet av raden lägg till sist först' },
  { id: 'open-line', group: 'Lägen', title: 'Börja på ett nytt stycke', keys: ['o', 'O'], more: 'o öppnar en ny rad under, O en ny rad ovanför.', words: 'ny rad under ovanför nytt stycke radbrytning' },
  { id: 'escape', group: 'Lägen', title: 'Sluta skriva och gå till normalläge', keys: ['<Esc>', '<CapsLock>', '<C-c>'], more: 'Caps Lock fungerar som Esc så länge du är i Foxy Word, eftersom räven har tagit den andra.', words: 'normalläge lämna skrivläget escape klar caps lock capslock' },
  { id: 'capslock', group: 'Lägen', title: 'Få tillbaka vanliga Caps Lock', keys: [':set capslock=normal<CR>'], more: 'Annars fungerar tangenten som Esc här, och bara här. Ett ord i versaler gör du med gUiw.', words: 'caps lock capslock versaler stora bokstäver tangent' },
  { id: 'replace-mode', group: 'Lägen', title: 'Skriva över text', keys: ['R'], more: 'Varje tecken du skriver ersätter ett gammalt, tills du trycker Esc.', words: 'ersättningsläge insert tangenten skriva över' },
  { id: 'one-command', group: 'Lägen', title: 'Göra ett enda kommando mitt i skrivandet', keys: ['<C-o>'], more: 'Ctrl+O i skrivläge låter dig göra ett kommando och fortsätter sedan i skrivläge.', words: 'tillfälligt kommando från skrivläge' },

  // ---------------------------------------------------------------- Flytta
  { id: 'move', group: 'Flytta markören', title: 'Ett steg åt varje håll', keys: ['h', 'j', 'k', 'l'], more: 'h vänster, j ned, k upp, l höger. Piltangenterna fungerar också. Med siffra, som 5j, räknas hela stycken.', words: 'pilar upp ner vänster höger navigera röra' },
  { id: 'words', group: 'Flytta markören', title: 'Ord för ord', keys: ['w', 'b', 'e'], more: 'w till nästa ord, b till det förra, e till ordets slut.', words: 'hoppa ord nästa föregående' },
  { id: 'line-ends', group: 'Flytta markören', title: 'Till styckets början eller slut', keys: ['0', '$'], more: 'g0 och g$ gör samma sak för raden du ser på skärmen.', words: 'början slutet av raden home end' },
  { id: 'sentences', group: 'Flytta markören', title: 'Mening för mening', keys: ['(', ')'], more: 'På svenskt tangentbord: Ö och Ä, alltså med Skift.', words: 'nästa mening föregående mening hoppa' },
  { id: 'paragraphs', group: 'Flytta markören', title: 'Stycke för stycke', keys: ['{', '}'], more: 'På svenskt tangentbord: ö och ä.', words: 'nästa stycke föregående stycke hoppa klammer' },
  { id: 'document-ends', group: 'Flytta markören', title: 'Till dokumentets början eller slut', keys: ['gg', 'G'], words: 'överst nederst första raden sista raden början slutet' },
  { id: 'go-to-line', group: 'Flytta markören', title: 'Till ett visst radnummer', keys: ['12G', ':12<CR>'], words: 'gå till rad nummer hoppa' },
  { id: 'find-character', group: 'Flytta markören', title: 'Till ett visst tecken på raden', keys: ['fk', 'tk', ';'], more: 'fk hoppar till nästa k, tk stannar precis före det, och ; upprepar.', words: 'hoppa till bokstav tecken hitta på raden' },
  { id: 'scroll', group: 'Flytta markören', title: 'Bläddra en halv eller hel sida', keys: ['<C-d>', '<C-u>', '<C-f>', '<C-b>'], more: 'Ctrl+D och Ctrl+U går en halv sida ned och upp, Ctrl+F och Ctrl+B en hel.', words: 'scrolla sida page up page down bläddra' },
  { id: 'center', group: 'Flytta markören', title: 'Lägga raden mitt på skärmen', keys: ['zz', 'zt', 'zb'], more: 'zt lägger den överst och zb nederst.', words: 'centrera vyn skärmen mitten' },
  { id: 'jump-back', group: 'Flytta markören', title: 'Tillbaka dit du var', keys: ['<C-o>', '<C-i>'], more: 'Ctrl+O går bakåt bland dina hopp och Ctrl+I framåt.', words: 'gå tillbaka hopplista förra stället' },
  { id: 'marks', group: 'Flytta markören', title: 'Sätta ett märke och hitta tillbaka', keys: ['ma', "'a"], more: 'ma lägger märket a där du står. Apostrof och a tar dig tillbaka.', words: 'bokmärke märke mark kom ihåg plats' },

  // ---------------------------------------------------------------- Ändra text
  { id: 'delete-char', group: 'Ändra text', title: 'Radera ett tecken', keys: ['x'], words: 'ta bort bokstav sudda delete' },
  { id: 'delete-word', group: 'Ändra text', title: 'Radera ordet', keys: ['daw', 'dw'], more: 'daw tar hela ordet du står i, dw tar från markören till nästa ord.', words: 'ta bort ord sudda klipp' },
  { id: 'delete-sentence', group: 'Ändra text', title: 'Radera meningen', keys: ['das'], words: 'ta bort mening stryka' },
  { id: 'delete-paragraph', group: 'Ändra text', title: 'Radera stycket', keys: ['dap', 'dd'], more: 'I DOC är varje stycke en rad, så dd räcker.', words: 'ta bort stycke rad radera hela raden stryka' },
  { id: 'delete-to-end', group: 'Ändra text', title: 'Radera resten av raden', keys: ['D'], words: 'ta bort till slutet resten' },
  { id: 'delete-all', group: 'Ändra text', title: 'Radera allt', keys: [':%d<CR>'], more: 'u ångrar om du inte menade det.', words: 'tömma dokumentet ta bort allting rensa' },
  { id: 'change-word', group: 'Ändra text', title: 'Byta ut ordet', keys: ['ciw'], more: 'Ordet försvinner och du kan skriva ett nytt direkt. Det nya får samma formatering.', words: 'ändra ersätta ord skriva om' },
  { id: 'change-sentence', group: 'Ändra text', title: 'Skriva om meningen', keys: ['cis'], words: 'byt ut ändra mening' },
  { id: 'change-paragraph', group: 'Ändra text', title: 'Skriva om stycket', keys: ['cip', 'cc'], words: 'byt ut ändra stycke rad' },
  { id: 'change-quotes', group: 'Ändra text', title: 'Byta ut det som står inom parentes eller citattecken', keys: ['ci(', 'ci"'], more: 'Fungerar med raka citattecken och med alla sorters parenteser.', words: 'inuti inom citattecken parentes ändra' },
  { id: 'replace-char', group: 'Ändra text', title: 'Byta ett tecken', keys: ['ra'], more: 'r och sedan det nya tecknet.', words: 'ersätta en bokstav rätta stavfel' },
  { id: 'copy', group: 'Ändra text', title: 'Kopiera', keys: ['yiw', 'yy', '<Mod-c>'], more: 'y kopierar det du pekar ut: yiw ordet, yis meningen, yap stycket, yy raden. Det hamnar i datorns vanliga urklipp, med formateringen.', words: 'kopiera yank urklipp copy' },
  { id: 'paste', group: 'Ändra text', title: 'Klistra in', keys: ['p', 'P', '<Mod-v>'], more: 'p klistrar in efter markören och P före. Det som ligger i datorns urklipp är alltid det som klistras in.', words: 'klistra in paste sätt in urklipp' },
  { id: 'cut', group: 'Ändra text', title: 'Klippa ut', keys: ['dd', 'diw', '<Mod-x>'], more: 'Allt du raderar med d hamnar i urklipp. Klistra in det med p.', words: 'klipp ut cut flytta' },
  { id: 'move-paragraph', group: 'Ändra text', title: 'Flytta ett stycke', keys: ['dd', 'p'], more: 'Klipp ut stycket med dd, gå dit du vill ha det och tryck p.', words: 'flytta stycke rad upp ner byta plats ordning' },
  { id: 'swap', group: 'Ändra text', title: 'Byta plats på två tecken eller rader', keys: ['xp', 'ddp'], more: 'xp byter plats på två bokstäver, ddp flyttar ned raden ett steg.', words: 'kasta om bokstäver byta plats' },
  { id: 'clips', group: 'Ändra text', title: 'Se det du har kopierat', keys: ['<Space>y'], more: 'Visar en ruta med det du senast kopierat och klippt ut. Klicka på något, eller tryck dess siffra, så är det det som p klistrar in.', words: 'urklipp historik kopieringar buffert ruta lista clipboard tidigare kopierat' },
  { id: 'registers', group: 'Ändra text', title: 'Spara flera urklipp', keys: ['"ayy', '"ap'], more: 'Citattecken och en bokstav väljer register. "ayy kopierar raden till a, och "ap klistrar in den.', words: 'register flera urklipp lådor' },
  { id: 'join', group: 'Ändra text', title: 'Slå ihop med raden under', keys: ['J'], words: 'sammanfoga förena rader stycken ta bort radbrytning' },
  { id: 'case', group: 'Ändra text', title: 'Stora och små bokstäver', keys: ['~', 'gUiw', 'guiw'], more: '~ byter på ett tecken, gUiw gör ordet till versaler och guiw till gemener.', words: 'versaler gemener stor bokstav liten bokstav' },
  { id: 'macro', group: 'Ändra text', title: 'Spela in och spela upp', keys: ['qa', 'q', '@a'], more: 'qa börjar spela in, q slutar och @a spelar upp. 10@a gör det tio gånger.', words: 'makro automatisera spela in upprepa många' },
  { id: 'soft-break', group: 'Ändra text', title: 'Radbrytning utan nytt stycke', keys: ['<S-CR>'], more: 'Skift och Retur i skrivläge.', words: 'mjuk radbrytning ny rad samma stycke dikt', only: 'docx' },

  // ---------------------------------------------------------------- Markera
  { id: 'visual', group: 'Markera', title: 'Markera text', keys: ['v', 'V'], more: 'v markerar tecken för tecken och V hela rader. Flytta sedan markören och välj vad som ska hända. Drar du med musen hamnar du i visuellt läge av dig självt.', words: 'välj text selektera shift pilar mus dra' },
  { id: 'visual-paragraph', group: 'Markera', title: 'Markera ett ord, en mening eller ett stycke', keys: ['viw', 'vis', 'vip'], words: 'välj hela stycket ordet meningen' },
  { id: 'select-all', group: 'Markera', title: 'Markera allt', keys: ['ggVG', '<Mod-a>'], words: 'hela dokumentet välj allt' },
  { id: 'visual-block', group: 'Markera', title: 'Markera en kolumn', keys: ['<C-v>'], more: 'Ctrl+V markerar en ruta. I skriver före den på alla rader samtidigt.', words: 'block kolumn rektangel flera rader samtidigt' },
  { id: 'reselect', group: 'Markera', title: 'Markera samma sak igen', keys: ['gv'], words: 'förra markeringen' },

  // ---------------------------------------------------------------- Formatera
  { id: 'bold', group: 'Formatera', title: 'Fetstil', keys: ['<Space>biw', 'B', '<Mod-b>'], more: 'Mellanslag, b och sedan vad: biw ordet, bis meningen, bb hela stycket. I markerad text räcker det med B, alltså Skift och b. Samma tangenter tar bort fetstilen.', words: 'fet fetstil fetstilt bold tjock halvfet stark' },
  { id: 'italic', group: 'Formatera', title: 'Kursivt', keys: ['<Space>iiw', 'I', '<Mod-i>'], more: 'Mellanslag, i och sedan vad, till exempel iiw för ordet. I markerad text räcker det med I, alltså Skift och i.', words: 'kursiv kursivera italic luta sned' },
  { id: 'underline', group: 'Formatera', title: 'Understruket', keys: ['<Space>uiw', '<Mod-u>'], words: 'stryka under understrykning underline' },
  { id: 'strike', group: 'Formatera', title: 'Genomstruket', keys: ['<Space>siw'], words: 'stryka över överstrykning genomstruken strikethrough' },
  { id: 'highlight', group: 'Formatera', title: 'Överstrykningspenna', keys: ['<Space>hiw'], words: 'markera gult highlight färgpenna framhäva' },
  { id: 'code', group: 'Formatera', title: 'Kod', keys: ['<Space>ciw'], words: 'monospace programkod fast bredd' },
  { id: 'clear', group: 'Formatera', title: 'Ta bort formatering', keys: ['<Space>r'], more: 'Gäller det markerade, eller ordet du står i.', words: 'rensa formatering vanlig text nollställ', only: 'docx' },
  { id: 'heading', group: 'Formatera', title: 'Rubrik', keys: ['<Space>1', '<Space>2', '<Space>3'], more: '1 är störst. Du kan också börja raden med # och mellanslag.', words: 'rubrik överskrift titel kapitel heading nivå' },
  { id: 'body', group: 'Formatera', title: 'Vanlig brödtext', keys: ['<Space>0'], words: 'ta bort rubrik normal brödtext vanlig' },
  { id: 'quote', group: 'Formatera', title: 'Citat', keys: ['<Space>q'], more: 'Du kan också börja raden med > och mellanslag.', words: 'blockcitat citera indraget' },
  { id: 'font', group: 'Formatera', title: 'Byta typsnitt', keys: ['<Space>f'], more: 'Med markerad text i DOC gäller valet bara den, annars hela dokumentet. I MD ändras bara hur det ser ut på skärmen.', words: 'typsnitt font teckensnitt stil bokstäver garamond courier' },
  { id: 'font-size', group: 'Formatera', title: 'Ändra textens storlek i dokumentet', keys: ['+', '-', '<Space>f'], more: 'Markera text och tryck + eller -. Hela dokumentets storlek väljs i samma lista som typsnittet, med mellanslag f.', words: 'storlek punkter större mindre teckenstorlek', only: 'docx' },
  { id: 'align', group: 'Formatera', title: 'Vänster, centrerat, höger eller raka kanter', keys: ['<Space>al', '<Space>ac', '<Space>ar', '<Space>aj'], words: 'justera centrera högerställ marginaljustera raka kanter mitten', only: 'docx' },
  { id: 'link', group: 'Formatera', title: 'Länk', keys: ['[text](adress)'], more: 'Skrivs så i MD. I DOC följer länkar med när du klistrar in text.', words: 'länka webbadress url hyperlänk' },

  // ---------------------------------------------------------------- Stycken
  { id: 'indent-style', group: 'Stycken', title: 'Styckeindelning: indrag eller blankrad', keys: ['<Space>p', ':set paragraphs=space<CR>'], more: 'Mellanslag p växlar i dokumentet du har öppet. Inställningen paragraphs bestämmer hur nya DOC börjar: indent eller space.', words: 'styckeindelning indrag blankrad mellanrum mellan stycken första raden avstånd', only: 'docx' },
  { id: 'indent', group: 'Stycken', title: 'Flytta in eller ut ett stycke', keys: ['>>', '<<'], more: 'I listor ändrar det nivån. Tabb och Skift+Tabb gör samma sak i skrivläge.', words: 'indrag marginal in ut nivå tabb' },
  { id: 'bullets', group: 'Stycken', title: 'Punktlista', keys: ['<Space>l'], more: 'Du kan också börja raden med - och mellanslag. Retur på en tom punkt avslutar listan.', words: 'lista punkter punktlista streck uppräkning' },
  { id: 'numbers', group: 'Stycken', title: 'Numrerad lista', keys: ['<Space>o'], more: 'Du kan också börja raden med 1. och mellanslag.', words: 'numrerad lista siffror ordnad' },
  { id: 'end-list', group: 'Stycken', title: 'Avsluta en lista', keys: ['<CR>'], more: 'Tryck Retur på en tom punkt i skrivläge.', words: 'komma ur listan sluta punkter' },
  { id: 'reflow', group: 'Stycken', title: 'Bryta om raderna i ett stycke', keys: ['gqip'], more: 'Med :set formatprg= kan gq köra ett eget kommando i stället, till exempel prettier.', words: 'radbryt formatera om stycke wrap radlängd gq', only: 'md' },
  { id: 'page-break', group: 'Stycken', title: 'Sidbrytning', keys: ['<Mod-CR>'], more: 'I skrivläge. Resten av texten hamnar på en ny sida.', words: 'ny sida sidbrytning', only: 'docx' },
  { id: 'typography', group: 'Stycken', title: 'Typografiska citattecken och tankstreck', keys: [], more: 'Raka citattecken, två bindestreck och tre punkter blir typografiska medan du skriver. Backsteg direkt efter tar tillbaka det. Slå av med :set notypography.', words: 'citattecken tankstreck ellips tre punkter raka automatisk rättning' },

  // ---------------------------------------------------------------- Sök
  { id: 'search', group: 'Sök och ersätt', title: 'Söka', keys: ['/räv<CR>', '<Mod-f>'], more: 'n går till nästa träff och N till den förra.', words: 'hitta leta sök find ord i texten' },
  { id: 'search-word', group: 'Sök och ersätt', title: 'Söka efter ordet du står på', keys: ['*', '#'], more: '* söker framåt och # bakåt.', words: 'samma ord nästa förekomst' },
  { id: 'clear-search', group: 'Sök och ersätt', title: 'Släcka sökträffarna', keys: ['<Esc>', ':noh<CR>'], words: 'ta bort gul markering sökning' },
  { id: 'substitute', group: 'Sök och ersätt', title: 'Ersätta överallt', keys: [':%s/gammalt/nytt/g<CR>'], more: 'Lägg till c på slutet, alltså gc, så frågar programmet vid varje träff.', words: 'byt ut alla ersätt sök och ersätt replace' },
  { id: 'substitute-selection', group: 'Sök och ersätt', title: 'Ersätta bara i det markerade', keys: [':s/gammalt/nytt/g<CR>'], more: 'Markera först. När du trycker : fylls området i av sig självt.', words: 'ersätt i markering stycke' },

  // ---------------------------------------------------------------- Filer
  { id: 'save', group: 'Filer', title: 'Spara', keys: [':w<CR>', '<Space>w', '<Mod-s>'], words: 'spara skriv fil save' },
  { id: 'save-as', group: 'Filer', title: 'Spara med nytt namn eller i nytt format', keys: [':w kapitel.docx<CR>', '<Mod-S-s>'], more: 'Slutar namnet på .docx blir det en Word-fil, slutar det på .md blir det Markdown. Texten görs om åt dig.', words: 'spara som konvertera word markdown byt format exportera docx md' },
  { id: 'quit', group: 'Filer', title: 'Avsluta', keys: [':q<CR>', ':wq<CR>', 'ZZ'], more: ':wq och ZZ sparar först. :q! stänger utan att spara.', words: 'stänga lämna avsluta exit hur kommer jag ut vim' },
  { id: 'files', group: 'Filer', title: 'Visa mappar och filer', keys: ['<Space>e', '<Mod-S-e>'], more: 'Fäller ut filpanelen till vänster. j och k flyttar, l eller Retur öppnar, h fäller ihop och Esc går tillbaka till texten.', words: 'filpanel filträd mapp katalog sidopanel mappstruktur bläddra explorer sidebar' },
  { id: 'files-change', group: 'Filer', title: 'Skapa, byta namn på och slänga filer', keys: ['a', 'A', 'r', 'd'], more: 'I filpanelen: a gör en ny fil, A en ny mapp, r byter namn och d slänger i papperskorgen.', words: 'ny mapp döp om radera fil ta bort fil filpanel' },
  { id: 'open', group: 'Filer', title: 'Öppna en fil', keys: ['<Mod-o>', ':e namn.md<CR>'], words: 'öppna fil ladda dokument' },
  { id: 'new', group: 'Filer', title: 'Nytt dokument', keys: ['<Space>n', '<Mod-n>'], more: 'Sedan väljer du MD eller DOC med m eller d.', words: 'ny fil skapa nytt dokument börja' },
  { id: 'formats', group: 'Filer', title: 'Skillnaden mellan MD och DOC', keys: [], more: 'MD är ren text med enkla tecken för rubriker och fetstil, och går att öppna överallt. DOC är en Word-fil där du ser formateringen direkt och kan välja typsnitt.', words: 'markdown word skillnad vilket format välja md doc docx' },
  { id: 'pdf', group: 'Filer', title: 'Göra en PDF', keys: [':export text.pdf<CR>'], words: 'pdf exportera skriva ut print' },
  { id: 'insert-file', group: 'Filer', title: 'Sätta in en annan fil i texten', keys: [':r namn.md<CR>'], words: 'infoga fil läsa in' },
  { id: 'drafts', group: 'Filer', title: 'Hitta osparad text', keys: ['<Space>n'], more: 'Allt du skriver sparas hela tiden som utkast. Stängs programmet oväntat ligger utkastet på startsidan nästa gång.', words: 'kraschade försvann återställa utkast osparat glömde spara säkerhetskopia' },
  { id: 'autosave', group: 'Filer', title: 'Spara automatiskt', keys: [':set autosave<CR>'], words: 'automatisk sparning autospara' },
  { id: 'words-count', group: 'Filer', title: 'Räkna ord och tecken', keys: ['g<C-g>'], more: 'Antalet ord står också i statusraden längst ned.', words: 'antal ord ordräknare tecken lästid statistik' },

  // ---------------------------------------------------------------- Utseende
  { id: 'settings', group: 'Utseende', title: 'Öppna inställningarna', keys: ['<Space>,', '<Mod-,>'], words: 'inställningar konfigurera anpassa ändra alternativ preferences' },
  { id: 'foxyrc', group: 'Utseende', title: 'Inställningsfilen foxyrc', keys: [':e $FOXYRC<CR>'], more: 'Samma språk som en vimrc: set-rader och egna tangenter med nmap, imap och vmap. Ändringar gäller så fort du sparar.', words: 'konfigurationsfil vimrc dotfiles egna tangenter mappa om nmap imap' },
  { id: 'map', group: 'Utseende', title: 'Göra egna tangenter', keys: [':nmap Q :wq<CR>'], more: 'Lägg raden i foxyrc för att behålla den. nmap gäller normalläge, imap skrivläge och vmap markerad text.', words: 'mappa tangent genväg egen kortkommando ändra tangent' },
  { id: 'theme', group: 'Utseende', title: 'Byta tema', keys: ['<Space>t', ':set theme=ember<CR>'], more: 'Mellanslag t går till nästa. Teman: acme (ljust), ember (varmt mörkt), slate (blågrått) och auto.', words: 'mörkt läge ljust läge färger tema dark mode bakgrund' },
  { id: 'zoom', group: 'Utseende', title: 'Större eller mindre text på skärmen', keys: ['+', '-', '<Mod-+>', '<Mod-->'], more: 'Plus och minus i normalläge. Ändrar bara hur det ser ut för dig, inte dokumentet.', words: 'zooma större text mindre text förstora läsa bättre' },
  { id: 'fullscreen', group: 'Utseende', title: 'Helskärm', keys: ['<F11>', '<Space>F'], more: 'Programmet startar i helskärm. Lägg ”set nofullscreen” i foxyrc om det ska starta i ett fönster.', words: 'fullskärm fönster lämna helskärm fullscreen' },
  { id: 'focus', group: 'Utseende', title: 'Tona ned allt utom det du skriver på', keys: ['<Space>z', ':set focus=sentence<CR>'], more: 'Mellanslag z växlar mellan stycke, mening och av.', words: 'fokus koncentration distraktionsfritt zen dimma' },
  { id: 'typewriter', group: 'Utseende', title: 'Hålla raden mitt på skärmen', keys: [':set typewriter<CR>'], words: 'skrivmaskinsläge centrera rad' },
  { id: 'line-numbers', group: 'Utseende', title: 'Radnummer', keys: [':set nonumber<CR>', ':set norelativenumber<CR>'], more: 'Numren räknas från raden du står på, så att du ser att 5j går fem rader ned. De göms medan du skriver.', words: 'relativa radnummer dölja visa siffror i marginalen' },
  { id: 'cursorline', group: 'Utseende', title: 'Bandet på raden där du är', keys: [':set nocursorline<CR>'], more: 'Ett genomskinligt band visar raden du står på. Slå på det igen med :set cursorline.', words: 'markera raden aktuell rad rektangel band streck' },
  { id: 'quiet', group: 'Utseende', title: 'Välja vad som syns medan du skriver', keys: [':set noquiet<CR>'], more: 'Normalt göms radnummer och statusrad i skrivläge. noquiet låter dem vara kvar.', words: 'distraktionsfri gömma statusrad radnummer försvinner' },
  { id: 'line-width', group: 'Utseende', title: 'Bredare eller smalare text', keys: [':set linewidth=80<CR>', ':set lineheight=1.8<CR>'], more: 'linewidth är ungefär antalet tecken per rad, lineheight är radavståndet.', words: 'radlängd marginaler bredd radavstånd kolumn' },
  { id: 'spell', group: 'Utseende', title: 'Stavningskontroll', keys: [':set spell<CR>'], more: 'Högerklicka på ett understruket ord för förslag.', words: 'rättstavning stavfel felstavat ordlista' },
  { id: 'conceal', group: 'Utseende', title: 'Visa eller gömma Markdown-tecknen', keys: [':set noconceal<CR>'], more: 'Normalt syns stjärnor och nummertecken bara på raden du står på.', words: 'stjärnor syns inte markdown tecken dölj visa', only: 'md' },

  // ---------------------------------------------------------------- Skript
  { id: 'filter', group: 'Skript', title: 'Köra text genom ett kommando', keys: ['!ipsort<CR>', ':%!sort<CR>'], more: '! och ett mål, till exempel !ip för stycket. Skriv sedan kommandot. Resultatet ersätter texten, och formateringen i DOC följer med. :%! tar hela dokumentet.', words: 'skalskript shell script terminal filter formatera pipe kommando bash sortera' },
  { id: 'pipe-out', group: 'Skript', title: 'Skicka text till ett kommando och se svaret', keys: [':w !wc<CR>', ":'<,'>w !node<CR>"], more: 'Texten ändras inte. Svaret visas under den. Markera först om bara en del ska skickas.', words: 'kör kod node python utdata output resultat shell' },
  { id: 'shell', group: 'Skript', title: 'Köra ett kommando', keys: [':!ls<CR>'], words: 'terminal shell kommando köra program' },
  { id: 'insert-output', group: 'Skript', title: 'Sätta in svaret från ett kommando', keys: [':r !date<CR>'], words: 'infoga utdata datum dagens datum resultat' },
  { id: 'scripts', group: 'Skript', title: 'Egna skript', keys: ['<Space>x', ':script namn<CR>'], more: 'Lägg skript i mappen scripts bredvid foxyrc, så dyker de upp i listan. De får texten in och det de skriver ut ersätter den.', words: 'skriptmapp mina skript egna kommandon lägga till skript' },
  { id: 'aftersave', group: 'Skript', title: 'Köra ett skript varje gång du sparar', keys: [':set aftersave=till-pdf.sh<CR>'], more: 'Skriptet får filens sökväg som första argument.', words: 'automatiskt efter sparning pandoc pdf hook formatera filen' },
  { id: 'formatprg', group: 'Skript', title: 'Välja vad gq kör', keys: [':set formatprg="prettier --parser markdown"<CR>'], words: 'formatera prettier pandoc fmt gq formatprg' },

  // ---------------------------------------------------------------- Räven
  { id: 'fox', group: 'Räven', title: 'Fråga räven', keys: ['<F1>', '<Space>?', ':help fetstil<CR>'], more: 'Du kan också klicka på honom. Han svarar bara på frågor om tangenter och om hur programmet används.', words: 'hjälp fråga räven assistent ai' },
  { id: 'fox-private', group: 'Räven', title: 'Vart tar mina frågor vägen?', keys: [], more: 'Ingenstans. Språkmodellen körs på din dator, och varken frågor eller texter skickas iväg. Nätet används bara när du hämtar modellen, och en ordlista om du slår på stavningskontrollen på Windows eller Linux.', words: 'integritet privat internet molnet skickas data säkerhet ai språkmodell' },
  { id: 'fox-model', group: 'Räven', title: 'Byta språkmodell', keys: [':set model=gemma-4-e4b<CR>'], more: 'gemma-4-e2b är standard. gemma-4-e4b är större och träffsäkrare. Du kan också ange en egen GGUF-fil eller ollama:namn.', words: 'modell ai gemma ollama llama gguf öppen större' },
  { id: 'fox-hide', group: 'Räven', title: 'Gömma räven', keys: [':set nofox<CR>'], words: 'ta bort räven dölj stör' },
];

export const helpById = new Map(HELP.map((entry) => [entry.id, entry]));

// ---------------------------------------------------------------- composed commands

/** Verbs and targets that the fox may combine freely, because every combination works. */
export const VERBS = {
  radera: { keys: 'd', does: 'Raderar' },
  'byt ut': { keys: 'c', does: 'Raderar och låter dig skriva något nytt i stället för' },
  kopiera: { keys: 'y', does: 'Kopierar' },
  markera: { keys: 'v', does: 'Markerar' },
  fetstil: { keys: '<Space>b', does: 'Gör fet:' },
  kursiv: { keys: '<Space>i', does: 'Gör kursiv:' },
  understruken: { keys: '<Space>u', does: 'Stryker under' },
  versaler: { keys: 'gU', does: 'Gör till versaler:' },
  gemener: { keys: 'gu', does: 'Gör till gemener:' },
  'indrag in': { keys: '>', does: 'Flyttar in' },
  'indrag ut': { keys: '<', does: 'Flyttar ut' },
} as const;

const count = (n: number, one: string, many: string) => (n > 1 ? `${n} ${many}` : one);
export const TARGETS = {
  ordet: { keys: (n: number) => (n > 1 ? `${n}w` : 'iw'), what: (n: number) => count(n, 'ordet', 'ord framåt') },
  meningen: { keys: (n: number) => `${n > 1 ? n : ''}is`, what: (n: number) => count(n, 'meningen', 'meningar') },
  stycket: { keys: (n: number) => `${n > 1 ? n : ''}ap`, what: (n: number) => count(n, 'stycket', 'stycken') },
  'resten av raden': { keys: () => '$', what: () => 'resten av raden' },
  'början av raden': { keys: () => '0', what: () => 'allt från radens början' },
  'inom parentes': { keys: () => 'i(', what: () => 'det som står inom parentesen' },
  'inom citattecken': { keys: () => 'i"', what: () => 'det som står inom citattecknen' },
  'till slutet': { keys: () => 'G', what: () => 'allt härifrån till slutet' },
  'till början': { keys: () => 'gg', what: () => 'allt härifrån till början' },
  'förra ordet': { keys: (n: number) => `${n > 1 ? n : ''}b`, what: (n: number) => count(n, 'ordet före markören', 'ord bakåt') },
} as const;
export type Verb = keyof typeof VERBS;
export type Target = keyof typeof TARGETS;

export interface Composed {
  keys: string;
  text: string;
}
export function compose(verb: Verb, target: Target, times = 1): Composed {
  const n = Math.max(1, Math.min(99, Math.round(times) || 1));
  return { keys: VERBS[verb].keys + TARGETS[target].keys(n), text: `${VERBS[verb].does} ${TARGETS[target].what(n)}.` };
}

// ---------------------------------------------------------------- showing keys

const NAMES: Record<string, string> = {
  Space: 'mellanslag', Esc: 'Esc', CapsLock: 'Caps Lock', CR: 'Retur', Tab: 'Tabb', BS: 'Backsteg', Up: '↑', Down: '↓', Left: '←', Right: '→',
};
/** Splits a key sequence into caps to draw: `<Space>biw` becomes mellanslag, b, i, w. */
/**
 * Where Ctrl is the only key for shortcuts, Vim needs most of them in normal mode. Those that
 * collide take Shift as well, as they do in a terminal.
 */
export const VIM_NEEDS = new Set([...'abcdefghijlmnoprtuvwxy']);
export function keyCaps(keys: string, mac: boolean): string[] {
  // A whole command line is easier to read in one piece.
  const command = /^([:/])(.+?)(<CR>)?$/.exec(keys);
  if (command) return [command[1] + command[2], ...(command[3] ? [NAMES.CR] : [])];
  if (/^\[/.test(keys)) return [keys];
  return (keys.match(/<[^<>\s]+>|./gsu) ?? []).map((key) => {
    const named = /^<(.+)>$/.exec(key)?.[1];
    if (!named) return key;
    const parts = named === '--' ? ['-'] : named.split(/-(?=.)/);
    const base = parts.pop()!;
    if (!mac && parts.length === 1 && parts[0] === 'Mod' && VIM_NEEDS.has(base)) parts.push('S');
    const label = NAMES[base] ?? (parts.length ? base.toUpperCase() : base);
    const mods = parts.map((mod) =>
      mac ? { C: '⌃', S: '⇧', A: '⌥', M: '⌘', Mod: '⌘' }[mod] : { C: 'Ctrl+', S: 'Skift+', A: 'Alt+', M: 'Win+', Mod: 'Ctrl+' }[mod]);
    return mods.join('') + label;
  });
}

// ---------------------------------------------------------------- looking things up

const STOP = new Set('jag vill hur kan man gör göra att en ett det den de som på i och för med till av är om min mitt mina du dig mig ska skulle vad var när ha få får har så inte något någon tar ta mina vägen två tre fyra fem sex sju åtta nio tio the how do i to a'.split(' '));
const fold = (text: string): string => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const tokens = (text: string): string[] => (text.toLowerCase().match(/[\p{L}\d]+/gu) ?? []).filter((w) => !STOP.has(w)).map(fold);
/** Swedish piles endings on words, so the beginning is what is compared. */
const alike = (a: string, b: string): number => {
  if (a === b) return 1;
  const short = Math.min(a.length, b.length);
  let same = 0;
  while (same < short && a[same] === b[same]) same++;
  return same >= 4 && same >= short - 2 ? 0.75 : same >= 3 && same === short && short >= 4 ? 0.6 : 0;
};
const index = HELP.map((entry) => ({ entry, title: tokens(entry.title), words: tokens(`${entry.words ?? ''}`), more: tokens(entry.more ?? '') }));
const rarity = new Map<string, number>();
for (const { title, words } of index) for (const word of new Set([...title, ...words])) rarity.set(word, (rarity.get(word) ?? 0) + 1);

/** Finds entries by plain comparison of words. Quick enough to run on every key press. */
export function search(query: string, format?: 'md' | 'docx', limit = 8): HelpEntry[] {
  const wanted = tokens(query);
  const raw = query.trim();
  const scored = index.map(({ entry, title, words, more }) => {
    let score = 0;
    for (const word of wanted) {
      const best = (list: string[], weight: number) =>
        list.reduce((top, other) => Math.max(top, (alike(word, other) * weight) / Math.sqrt(rarity.get(other) ?? 1)), 0);
      score += Math.max(best(title, 4), best(words, 3), best(more, 1));
    }
    if (raw && entry.keys.some((keys) => keys === raw || keys.replace(/<Space>/g, ' ').trim() === raw || keys.replace(/<CR>$/, '') === raw)) score += 12;
    if (entry.only && format && entry.only !== format) score *= 0.4;
    return { entry, score };
  });
  return scored.filter((s) => s.score > 0.7).sort((a, b) => b.score - a.score).slice(0, limit).map((s) => s.entry);
}
