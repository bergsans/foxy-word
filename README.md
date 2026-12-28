# Foxy Word

A quiet word processor with [Vim](https://www.vim.org) keybindings, for Markdown, Word and [LaTeX](https://www.latex-project.org), with a fox you can ask for help. For macOS, Windows and Linux, and free.

## Contents

- [Why you might want it](#why-you-might-want-it)
- [Everything it does](#everything-it-does): [writing](#writing), [keys](#keys), [texts and files](#texts-and-files), [finding and moving](#finding-and-moving), [Swedish and English](#swedish-and-english), [the rest of the computer](#the-rest-of-the-computer)
- [The first five minutes](#the-first-five-minutes)
- [In more detail](#in-more-detail): [several files](#several-files), [two texts beside each other](#two-texts-beside-each-other), [finding your way](#finding-your-way), [alignment and pictures](#alignment-and-pictures), [notes](#notes), [what you have changed](#what-you-have-changed), [formats](#what-it-opens-and-saves), [PDF and LaTeX](#pdf-and-latex), [spelling](#spelling), [grammar](#grammar)
- [Make it yours](#make-it-yours): [scripts](#scripts), [language](#language)
- [The fox](#the-fox)
- [The thinking behind it](#the-thinking-behind-it): [where the keys come from](#where-the-keys-come-from), [where LaTeX comes from](#where-latex-comes-from)
- [This is a personal project](#this-is-a-personal-project): [licence](#licence)
- [Working on it](#working-on-it)
- [Install](#install): [updating](#to-update-it), [from a terminal](#from-a-terminal), [ready-made installers](#ready-made-installers)

![A recording: somebody writes, puts a misspelt word and a slip in the grammar right, makes a word italic with four keys, puts in a footnote and a picture of a hat, asks Fox how to delete three sentences, changes themes, turns a PDF into LaTeX and back, goes from one open file to another, has two of them beside each other, searches all of them, and looks at what has changed](docs/demo.gif)

## Why you might want it

Word processors are made for offices, and editors with Vim's keys are made for code. Foxy Word is made for texts. It looks like something from Plan 9, sets type the way Edward Tufte would, and behaves like Vim.

- **You know Vim, and you write prose.** `cis` rewrites a sentence, `dap` deletes a paragraph, and `space b i w` makes a word bold. What your fingers know already works here, in a Word document too.
- **You like plain text, and others send you Word files.** Open them, change them and send them back. What cannot be changed here, such as tables and comments, stays in the file as it was. And `:w letter.docx` makes a Word file of your Markdown.
- **You want to see the text and nothing else.** There is no ribbon and no ruler. It starts in full screen, and while you write, everything around the text goes away.
- **You write in Swedish, in English, or in both.** Each text is checked in its own language, and words from the other one are right as well. On a Swedish keyboard, `ö`, `ä` and `å` are of use in normal mode.
- **You want your texts to yourself.** They are ordinary files on your own computer. There is no account and no cloud, and the spelling, the grammar and the fox send nothing anywhere.
- **You want to do the writing yourself.** The language model looks for keys, and for slips in the grammar, when you ask it to. It has no way of writing a sentence for you.
- **You have a PDF and need what is in it.** It opens as LaTeX, which you can change and set again, or save as Word.
- **You want a tool that you can change.** The settings are a file like a vimrc, scripts can be in any language, and the program itself is yours to do what you like with.
- **You do not know Vim yet.** Click in the text and write, as anywhere else. Ask the fox for the rest, one key at a time.

Something else is better if several people write in the same text at once, if you work with comments and tracked changes in Word (they are kept in the file, but do not show here), if you need spelling for other languages than Swedish and English, or if you want somebody to call when it breaks.

## Everything it does

### Writing

- **Only the text** while you write, in full screen. The rest comes back with `Esc`, or when you move the mouse.
- **Markdown, Word or LaTeX**, chosen on the first page with `m`, `d` or `p`.
- **Headings, lists and quotations** with `space 1`, `space l` and `space q`, or with `#`, `-` and `>` at the beginning of a line, in Word documents as well.
- **Bold, italic, underlined, struck through, highlighted and code**, as verbs in Vim's grammar. `space b i w` makes a word bold, `space i i s` a sentence italic. In marked text, `B` and `I` are enough.
- **[To the left, in the middle, to the right](#alignment-and-pictures)** or straight on both sides, for text and for pictures, in every format. `space a c`
- **[Pictures](#alignment-and-pictures)** that you choose, drop in the text or paste, and that show there, in Markdown as well. `space P`
- **[Footnotes](#notes)** that stay footnotes, whatever format you save them in. `space N`
- **Typefaces, sizes and page breaks** in Word documents, and paragraphs that begin with an indent or come after a blank line.
- **Quotation marks, dashes and ellipses** as they should be in print, put in while you type, the way that the language of the text has them.
- **Focus** on the paragraph or the sentence that you are in, with the rest dimmed (`space z`), and `:set typewriter` to keep your line in the middle of the screen.
- **Three themes**, and a setting that follows the computer from light to dark. `space t`
- **Nine typefaces** come with it, from ET Book to Courier Prime, and those that your computer has can be used as well. `space f`
- **How it is going**: the number of words, a small curve of the last half hour, and with `g Ctrl+G` also the characters, the paragraphs, and how long it takes to read.

| Acme | Ember | Slate |
| --- | --- | --- |
| ![Acme](docs/acme.png) | ![Ember](docs/ember.png) | ![Slate](docs/slate.png) |

### Keys

- **Vim, for real**, in the grammar that Vim and [Neovim](https://neovim.io) share: modes, motions, text objects, counts, registers, macros, marks, columns, `.`, `:%s` and `:%!`.
- **A menu behind `space`** that comes if you hesitate, with the letter before each word as its key.
- **Relative numbers** in the margin, that say how far away each paragraph is, and a band on the row that you are on.
- **A Swedish keyboard** will do: `ö` and `ä` go between paragraphs, `Ö` and `Ä` between sentences, and `å` goes to the next misspelt word.
- **Caps Lock is Esc**, in this program only.
- **The mouse** is welcome. Click in the text to write there, and drag to mark something.
- **`Tab` fills in names** on the command line: files, settings, scripts and commands.
- **Your own keys**, in [a file like a vimrc](#make-it-yours).

### Texts and files

- **[Several files at once](#several-files)**, each with a tab, and Vim's own keys to go between them.
- **[Two texts beside each other](#two-texts-beside-each-other)**, such as one in Swedish and the same one in English, or one text in two places. `:vs`
- **Files and folders** in a panel that folds away, where you can make, rename and throw away files as well. `space e`
- **Where you left it** is where every text opens. The first page has the latest ones, with their last words to remember them by.
- **[Markdown, Word, RTF, LaTeX and plain text](#what-it-opens-and-saves)**, opened and saved, with the old `.doc` among them. Another ending on the name converts the text.
- **[PDFs in both directions](#pdf-and-latex).** Write LaTeX on the left and see the PDF on the right, made anew each time you save. Or open a PDF, and get its text as LaTeX.
- **Nothing is lost.** Drafts are kept while you write, also when you never save. If somebody else has changed the file in the meantime, you are asked before it is written over.

### Finding and moving

- **[All the headings](#finding-your-way)** in a list, with the number of words under each of them. `gO`
- **[Every text in the folder, searched](#finding-your-way)** with [ripgrep](https://github.com/BurntSushi/ripgrep), Word files included, and every place shown with the words around it. `:grep`
- **Paragraphs and whole sections** that change places with the ones above and below. `Option+↑`, `Option+↓` (`Alt` elsewhere)
- **[What you have changed](#what-you-have-changed)** since you saved, in the text itself. `space d`
- **Back to where you were**, step by step, through all of the files. `Ctrl+O`

### Swedish and English

- **[Spelling in two languages at once](#spelling).** A text in Swedish is checked as Swedish and one in English as British English, and a word from the other language is right as well. Nothing is changed behind your back.
- **[Grammar, when you ask for it](#grammar).** A language model on your own computer reads the text and asks about each change. Otherwise it keeps quiet. `space g`
- **A dictionary**, for the word that you are on: svenska.se for Swedish, and the one on a Mac, or Wiktionary, for the rest. `K`
- **The program itself** speaks both of them.

### The rest of the computer

- **[Shell scripts](#scripts).** Send text through any command, as in Vim, or keep scripts of your own in a folder. The formatting follows along.
- **One clipboard**, shared with the computer. The formatting comes along both ways, as Markdown where that is what you write, and so do pictures. A box shows what you have copied. `space y`
- **`foxy` in the terminal** opens a text or a folder, in tmux too, and `foxy --update` fetches a newer version.
- **[A fox](#the-fox)** who answers questions about the keys and the program, and about nothing else. `space ?`

## The first five minutes

[Installing it](#install) takes a couple of minutes. Then this is what you see:

![The first page](docs/start.png)

Press `m` for Markdown, `d` for a Word document or `p` for a PDF, which is written in LaTeX. Or go to one of your latest texts with `j` and `k`, and open it with Return. `:` and `space` do what they always do, so `:e` and `:grep` work here as well. Then:

| | |
| --- | --- |
| `i`, or click in the text | write |
| `Esc` or `Caps Lock` | back to normal mode |
| `space` | the menu, where the letter before each word is its key |
| `space e` | files and folders |
| `space y` | what you have copied |
| `space v` | the text as a PDF, beside it |
| `space b i w` | bold: `b`, and then what. `iw` a word, `is` a sentence, `ip` a paragraph |
| `B`, `I` in marked text | bold, italic |
| `+`, `-` | larger and smaller: the page, the picture that you are on, or marked text in a DOC |
| `space 1`, `space l`, `space q` | heading, list, quote |
| `space a c`, `space a r`, `space a l` | in the middle, to the right, and to the left again |
| `space P`, or drop one in the text | a picture |
| `space N` | a footnote, and back to the text again |
| `]s`, `z=` | the next misspelt word, and what it may have been |
| `space g` | go through the grammar |
| `K` | look up the word you are on in a dictionary |
| `gt`, `space space` | the next of the files that are open, and back to the last one |
| `:vs notes.md` | another text beside this one |
| `gO` | all the headings, to go to one of them |
| `Option+↑`, `Option+↓` (`Alt` elsewhere) | move the paragraph up and down, or on a heading, everything under it |
| `space /` | search all the texts in the folder |
| `space d` | what you have changed since you saved |
| `ö`, `ä` | the paragraph above and below, on a Swedish keyboard |
| `:w chapter.docx` | save, in the format that the name says |
| `space ?`, `F1`, or click the fox | ask |

It starts in full screen. `F11` leaves it, and `set nofullscreen` in the settings file makes that permanent.

![Working in a Word file, with the file panel open and a sentence marked](docs/working.png)

The numbers in the margin are relative, as with `relativenumber` in Vim. The red one is the line you are on, and the others say how far away the rest are, so that `3j` goes to *half a sentence, in pencil*.

## In more detail

### Several files

![Three files open, each with a tab at the top](docs/tabs.png)

Every file that you open gets a tab at the top, beside the others. When there is only one, there are no tabs to see.

| | |
| --- | --- |
| `:e notes.md`, `Cmd+O`, or `space e` | open another one |
| `gt`, `gT`, `3gt` | the next one, the one before, the third |
| `space space`, `Ctrl+6` | the one that you were in last, and back again |
| `Ctrl+Tab`, `Cmd+1` to `Cmd+9` | the same while you write. On Linux and Windows, `Alt` instead of `Cmd` |
| `:b notes`, `:b2`, `:bn`, `:bp`, `:ls` | by a part of the name, by number, next, before, or from a list |
| `Ctrl+O` | back through the places where you have been, in all of the files |
| `:q`, `:bd`, `Cmd+W`, or the cross | close it. With the last one, `:q` closes the window |
| `:wa`, `:qa`, `:wqa` | save all of them, close all of them, or both |

In Vim, buffers, windows and tabs are three different things. Here a file that is open has a tab, and that is all there is to it, so the commands for buffers and for tabs do the same. The place in the text, what can be undone and the PDF beside it stay with each file.

The program begins on the first page, where `1` opens the text that you were in last. Every file opens where you left it, also when somebody has changed it in the meantime. If you would rather have all the files from the last time open by themselves, there is `set resume`. `:e` with a name that is not there begins a new text, as in Vim, and `:e .` shows the folder.

`Tab` fills in the name after `:e`, and goes on to the next one that fits. If no name begins with what you have written, it is enough that it is somewhere in the name, so `:e ody` finds `2026-12-22-odysseus.md`. The same goes for `:vs`, `:w`, `:r`, `:b`, `:set` and `:script`.

### Two texts beside each other

![A text in English on the left and the same one in Swedish on the right](docs/beside.png)

| | |
| --- | --- |
| `:vs notes.md`, or `v` in the file panel | another text to the right of this one |
| `:vs`, or `space V` | the same text once more, to see the beginning while you write the end |
| `Ctrl+W h`, `Ctrl+W l`, `Ctrl+W w` | to the left, to the right, and to the other one |
| `:q` | close the side that you are on. The text is still open, with its tab |
| `:only` | close the other side |

The one with the filled square is the one that you are in, and `:e` and `gt` change what is on that side. Drag the line between them to give one of them more room.

### Finding your way

![A list of all the places with the same words in a folder of texts, with the words in a column of their own](docs/grep.png)

| | |
| --- | --- |
| `gO`, or `space O` | all the headings, and how many words there are under each. Choose one to go there |
| `]]`, `[[` | the next heading and the one before. On a Swedish keyboard, `gä` and `gö` |
| `:grep hat`, or `space /` | every place with those words, in all the texts in the folder |
| `:cn`, `:cp`, `:copen` | the next place, the one before, and the list again. `]q` and `[q` do the same |
| `Option+↑`, `Option+↓`, or `]e`, `[e` | the paragraph changes places with the one above or below, and the empty lines stay between them. On a heading, everything under it comes along, past the next section or the one before |

The folder is the one that the file panel shows, with everything in it. What you type is a pattern for [ripgrep](https://github.com/BurntSushi/ripgrep), which comes with the program: `:grep hats?` finds both one and several. `-w` looks for whole words, and `-g *.md` only in files like that. Word files are searched as the text that they show, and what you have not saved as it is now. PDFs are not searched.

### Alignment and pictures

![A Word document with its heading in the middle. Under the first paragraph is a drawing of a hat, with a frame around it and a corner to pull at, and a line in italics below it](docs/picture.png)

| | |
| --- | --- |
| `space a c`, `space a r`, `space a l` | in the middle, to the right, to the left. `space a j` makes both sides straight. On a Mac also `Cmd+E`, `Cmd+R`, `Cmd+L` and `Cmd+J` |
| `space P`, or `:picture hat.jpg` | a picture, chosen from your files or by its name, which `Tab` fills in |
| drop it in the text, or paste it | the same, from another program |
| `+`, `-`, or `:picture 40%` | larger and smaller, as a share of the width of the lines. In a Word document you can also click on it and pull its corner, or drag it to another place |

Alignment is for the paragraph that you are on, or for everything that is marked. The same keys once more take it away. A picture gets a line of its own, and from then on it is a paragraph like any other: it is put in the middle with the same keys, copied with `yy`, taken away with `dd`, and moved with `Option+↑` and `Option+↓`.

In a Word document the picture is in the file. Markdown and LaTeX only say where it is. If it is in the same folder as the text, or in one inside it, it stays there. Otherwise it is copied to a folder beside the text, which is called `chapter-pictures` if the text is `chapter.md`. Markdown shows the picture where it is mentioned, and the words come back when you are on that line. PNG, JPEG, GIF, WebP, SVG and AVIF will do, and on a Mac also HEIC and TIFF. Pictures on the web are not fetched.

Markdown has no signs for alignment, or for how large a picture is, so that is written in HTML: `<div align="center">` and `<img width="40%">`. GitHub and most others understand it. All of it comes along when you save the text in another format, or as a PDF.

### Notes

![A Word document with a note being written at the foot of the page](docs/note.png)

`space N` puts in a footnote after the word that you are on, and there you are, ready to write it. The same keys take you back, and from a number in the text to its note. While you write, it is `Cmd+Option+F` (`Ctrl+Alt+F` elsewhere), as in Word.

In a Word document the note is written at the foot of the page. In Markdown it is `[^1]` in the text and the note at the end of it, and in LaTeX it is `\footnote{}`. A note is a note in each of them, and stays one when you save the text in another format. The numbers look after themselves.

### What you have changed

![A text where a word is struck out and others have a colour behind them](docs/changes.png)

`space d` compares the text with the file on the disk, as `:DiffOrig` does in Vim's manual, and that name works too. What is new has a colour behind it, and what is gone stands where it was, struck out. You can go on writing meanwhile. `]c` and `[c` go between the changes, and `Esc` hides them.

### What it opens and saves

| | |
| --- | --- |
| `.md`, `.txt` and other plain text | As it is, line endings included. The pictures that a `.md` mentions show in it. |
| `.docx` | Typefaces, headings, lists, alignment, indents, pictures and notes can be changed. Tables, comments and everything else are kept in the file exactly as they were. A paragraph with empty rows in it becomes several, so that every line has a number. |
| `.doc` from Word 97–2003, and `.rtf` | The same, and tables and pictures come along. A `.doc` is saved with RTF in it, which is what Word itself did when others were meant to read it. If a file has something in it that cannot be shown or saved, such as comments or macros, you are told before anything is overwritten. |
| `.tex` | As it is. Commands step back, and headings and emphasis look like what they are. The PDF lies beside it and is made anew each time you save. |
| `.pdf` | Opens as LaTeX, and is made from any of the others. More about that below. |

`space e` shows files and folders, `:e name` opens one, and you can drop a file anywhere in the window. The name you save under decides the format. Files that are protected by a password, or older than Word 97, do not open.

### PDF and LaTeX

![A PDF that has been opened, changed and saved: its text as LaTeX on the left, and the PDF made from it on the right](docs/pdf.png)

**Write a PDF.** Press `p` on the first page, or open a `.tex` file. The LaTeX is on the left and the PDF on the right. Each time you save `text.tex`, `text.pdf` is written over and shown anew, at the place where you are. A click on a word in the PDF puts the cursor there in the text. If something is wrong in the LaTeX you are told where, and `:make` goes to the line. `space v` puts the PDF away, and brings it back.

**Open a PDF** and Foxy Word finds the text in it again: columns, headings, lists, footnotes, tables, formulas, links and pictures. When you save, the PDF is made anew from your text, and the one that you opened is kept beside it as `text-original.pdf`. Save as `.docx` or `.md` if you would rather have that.

This works with nearly every PDF that was made from a text. Scanned pages are pictures, and there is no text in them to get. Large formulas and complicated tables may need a hand, which is why you can always switch to the original and compare.

**Make a PDF of something else** with `:export text.pdf`. LaTeX sets Markdown and Word files too, and `$x^2$` in the text becomes a formula. `space v` shows the result beside the text.

LaTeX does not come with the program. Without it, Foxy Word makes the PDFs itself, in a plainer way and without formulas, and leaves those that were there before alone. The smallest one to install is [Tectonic](https://tectonic-typesetting.github.io), which fetches what a document needs the first time it is needed:

```sh
brew install tectonic
```

[MacTeX](https://www.tug.org/mactex/), [MiKTeX](https://miktex.org) and [TeX Live](https://www.tug.org/texlive/) will do as well. `:set nolatex` makes PDFs from Markdown and Word without it.

### Spelling

![Misspelt words with a thin line under them, and suggestions in a box below one of them](docs/spelling.png)

A misspelt word gets a thin line under it, once you have finished writing it. Right-click it for suggestions, or do as in Vim:

| | |
| --- | --- |
| `]s`, `[s` | the next misspelt word, and the one before. On a Swedish keyboard, `å` and `Å` |
| `z=` | suggestions, in a box where a digit chooses. `1z=` takes the first one at once |
| `zg` | the word is right, and goes into your own list. `zug` takes it back |
| `zw` | the word is wrong, whatever the lists say. `zuw` takes it back |
| `space S` | turn it off, and on again |

**The text decides the language**, not the program. In a Swedish text every word is checked as Swedish, and one that is not Swedish is checked as English, so *deadline* and *mindfulness* are left alone. In an English text it is the other way around, and *lagom* and *smörgåsbord* are fine. English is British: *colour* and *centre* are right, *color* and *center* are not, and both *realise* and *realize* will do. `:set spelllang=sv` or `en` decides for the text.

Code, addresses, formulas and commands in LaTeX are left alone. So are names in the middle of a sentence, whole sentences in some other language, and texts that are neither in Swedish nor in English.

Swedish makes words as it goes along. *Kaffebönsaft* is not in any dictionary, but it is put together from words that can be put together like that, and so it is right. *Intresant* could be taken apart as well, but it is one slip away from a word that everybody uses, and so it is wrong.

The lists have a million Swedish words and 230,000 English ones, and come with the program. Your own are in `~/.config/foxy-word/words.txt`, one to a line, and you can edit the file as you like. A new `.docx` says which language it is in, so that Word does not underline all of it. `npm run words` makes the lists again from their sources, after changes in [`scripts/words`](scripts/words).

`K` looks up the word that you are on, or what you have marked: at [svenska.se](https://svenska.se) if it is Swedish, and otherwise in the dictionary on a Mac, or in [Wiktionary](https://en.wiktionary.org) elsewhere. `set keywordprg=dict://%s` uses the dictionary on a Mac for all of them. `%s` is the word, and any address will do, or a command.

### Grammar

![A sentence with one word marked, and a box below it that asks whether it should be another](docs/grammar.png)

`space g` goes through the grammar, from where you are and all the way around. The language model reads one sentence at a time, and you are asked about each thing that it would change, as with `:s///c`:

| | |
| --- | --- |
| `y` | change it |
| `n` | leave it, and do not ask about it again, the next day either |
| `a` | change the rest without asking |
| `q`, `Esc` | stop |

Mark something first, and only that is read. `:grammar` does the same, and takes lines, as in `:.,$grammar`. `:grammar!` asks about what you have said no to as well. `u` takes back what you have said yes to.

**It is only there when you ask for it.** Nothing in the text is underlined, and nothing changes without a yes. If you go on writing while it reads, it lets you be, and tells you at the bottom that there are suggestions waiting.

**It cannot write.** The model answers with a whole sentence, but [`sieve.ts`](src/shared/grammar/sieve.ts) takes that apart and lets very little through. It may change the form of a word, move it, and put in or take out the smallest ones, such as *it*, *is* and *to*. Another word than yours, a sentence that has become a different one, commas, dashes, capital letters, and whatever is right both ways: all of that is thrown away before you see it.

**It asks only about what it is sure of.** A model that has been told to look for mistakes finds some where there are none. So every change is weighed against the sentence as it was: how much likelier is it now? For a slip, such as *a* that should be *an*, a little is enough. One preposition for another, which people choose in different ways, takes a lot. A small word that is there twice takes no model at all.

**It is good, and it is not always right.** With sentences from novels and newspapers that have had one mistake put into each of them, a word that is missing or has the wrong ending, the model that comes first puts seven out of ten right in English, and six out of ten in Swedish. Where nothing is wrong, it still has something to say about one sentence in twenty-five. `:set model=gemma-4-e4b` is a larger one (5.2 GB) that finds one in ten more. Either way it is a second pair of eyes, and the text is yours.

The language model is the same one that Fox uses. It is fetched the first time that you ask for it, after a question, and everything happens on your own computer.

## Make it yours

`space ,` opens the settings. They are kept in `~/.config/foxy-word/foxyrc`, in the same language as a vimrc:

```vim
set theme=slate          " acme, ember, slate or auto
set linewidth=60         " characters to a line
set focus=paragraph      " dim everything but the paragraph you are in
set typewriter           " keep the line in the middle of the screen
set norelativenumber
set nofox                " but why?

imap jj <Esc>
nmap <leader>v :%!my-script.sh<CR>
```

Settings, mappings and scripts take effect at once. If you change the program itself, or its words in `locales/`, run `npm run app` again. It takes a minute or two.

### Scripts

```vim
!ip sort                 " a paragraph through a command
:%!prettier --parser markdown
:'<,'>w !node            " run the marked text and see the answer below
:r !date                 " put the answer in the text
:set aftersave=pandoc-pdf.sh
```

Scripts in `~/.config/foxy-word/scripts` show up under `space x`. They get the text on standard input, and what they print takes its place. The first comment lines in a script are its name and description. A script that fails changes nothing.

### Language

The program speaks English. `:set language=sv` makes it speak Swedish, and `:set language=auto` follows the computer.

Every word it says is in [`locales/en.json`](locales/en.json) and [`locales/sv.json`](locales/sv.json), in the format of [i18next](https://www.i18next.com/misc/json-format). Change what you like and run `npm run app` again. For another language, copy one of the files, translate it, and add it in [`i18n.ts`](src/shared/i18n.ts).

## The fox

![Asking the fox](docs/fox.png)

Fox can look up words in the help from the start. With a language model (fetched once, 3.3 GB), Fox understands whole questions. The model is [Gemma 4 E2B](https://huggingface.co/google/gemma-4-E2B-it-qat-q4_0-gguf), which is open under the Apache 2.0 licence. It runs on your own computer, and neither questions nor texts leave it. Once it has been fetched it is loaded when the program starts, so that nobody has to wait for it, and it takes about 4 GB of memory. `set nopreload` loads it when it is needed instead, and lets it go after ten minutes.

Fox only knows this program, and cannot be talked into anything else. That does not depend on asking the model nicely: a grammar forces everything it produces to be the names of entries in [`help.ts`](src/shared/help.ts), and the window shows the text that is written for those entries in `locales/`. The model has no way of saying a word of its own, and Fox never sees your document.

`:set model=gemma-4-e4b` gives Fox a larger model. A GGUF file of your own, `ollama:name` or the address of a local server works too, behind the same gate.

## The thinking behind it

**Old tools are not worse for being old.** Modes and `cw` come from the seventies, and mathematicians have mourned [a brand of chalk](https://claesmagnusberg.se/here-be-seaswines/2020-05-22-hagoromo-chalks-progress-and-vim/) for good reasons. So this is a mix: a grammar for keys from 1976, windows from Plan 9, typography after Edward Tufte, and next to them a small language model of today. Each is there because it is good at something, and not because of its date. I have tried to say [why it had to be Vim](https://claesmagnusberg.se/here-be-seaswines/2020-04-08-why-vim-a-personal-reflection/) before.

**A few keys that combine beat a hundred buttons.** First what you want to do, then with what: `dis` deletes a sentence, `ciw` changes a word, `space b i p` makes a paragraph bold. Learn one more verb and it works with every target you already know. That is [progress in user interfaces](https://claesmagnusberg.se/here-be-seaswines/2020-04-13-the-notion-of-progress-and-user-interfaces/) as well, only an older kind. There are buttons too, but they are few and wait until you ask for them, and the mouse is welcome.

**When you write, there is only the text.** Everything else fades away. Whatever is left on the page should be [signal and not noise](https://claesmagnusberg.se/here-be-seaswines/2020-04-18-progress-tools-and-two-cultures/), which is why there is no ruler, no ribbon and nothing that wants your attention.

**Small tools, tied together.** What Foxy Word cannot do, a script can: text goes out through a pipe and comes back changed. It is [the Unix philosophy](https://claesmagnusberg.se/here-be-seaswines/2020-04-11-on-the-unix-philosophy-taleb-and-foucault/), and it is also what makes [an interface collaborative instead of competitive](https://claesmagnusberg.se/here-be-seaswines/2020-08-11-competitive-collaborative-interfaces/). For the same reason your texts are ordinary files in ordinary formats. In an open system everything can be replaced, and that includes this program.

**The writing is yours.** The language model finds the right key, and looks for slips in the grammar if you ask it to. It does not finish your sentences, it does not make your tone friendlier, and it has no words of its own to put into them. [Writing is supposed to be a struggle](https://claesmagnusberg.se/here-be-seaswines/2026-12-19-why-we-should-and-should-not-imitate-machines/), and what comes out of it is not only the text. A tool can be strong and still be [tied to the mast](https://claesmagnusberg.se/here-be-seaswines/2026-12-22-odysseus-at-the-mast/).

**It does not have to suit everybody.** The world has room for large cities and for [small taverns](https://claesmagnusberg.se/here-be-seaswines/2020-05-02-when-bad-ux-is-good/). This is a tavern, with a fox in it.

### Where the keys come from

In 1976 Bill Joy, a student at Berkeley, gave the line editor `ex` a visual mode, and that became **vi**. His connection was so slow that every command had to be short, and on his terminal, a Lear Siegler ADM-3A, the arrows were painted on `h`, `j`, `k` and `l` and Esc sat where Tab is today. The keys have stayed ever since.

[**Vim**](https://www.vim.org) began in 1988, when Bram Moolenaar wanted a vi for his Amiga and started out from a clone called Stevie. It was released in 1991 as *Vi IMitation* and later became *Vi IMproved*. He looked after it for more than thirty years, until he died in 2023, and asked those who liked it to give something to children in Uganda. Others carry it on. [**Neovim**](https://neovim.io) was started in 2014 by Thiago de Arruda, to make the code easier to work in and the editor easier to build upon. Both are alive and well.

There is no Vim inside Foxy Word. The keys come from [codemirror-vim](https://github.com/replit/codemirror-vim), which speaks the same language in a web page. What a writer needs has been added on top, such as verbs for formatting and keys that are within reach on a Swedish keyboard.

More about it: [Where Vim came from](https://twobithistory.org/2018/08/05/where-vim-came-from.html) at Two-Bit History, and Vim's own [`:help`](https://vimhelp.org).

### Where LaTeX comes from

In 1977 Donald Knuth put his books aside. The proofs of a new edition of *The Art of Computer Programming* had come, the publisher had left metal type for something newer and cheaper, and the pages looked so bad that he [could not stand it](https://www.tug.org/whatis.html). So he set out to write a program that sets type properly. He thought that it would take six months, and it took nearly ten years. The result was **TeX**, which breaks a paragraph into lines by looking at all of it at once. He has long since stopped changing it, except for mistakes, and with each correction the version number comes one decimal closer to π.

TeX does exactly what it is told, and wants to be told everything. In the early 1980s Leslie Lamport wrote a set of commands on top of it, where you say *what* something is, a section, a list, a footnote, and leave what it should look like to somebody else. That became [**LaTeX**](https://www.latex-project.org), first released in 1984. Frank Mittelbach and others took over, gave out LaTeX2e in 1994, and [still look after it](https://www.tug.org/TUGboat/tb44-1/tb136mitt-history.pdf). It is free, and so is nearly everything in [the archive](https://ctan.org) that its users have filled with packages since then.

It belongs here for the same reason as Vim. It is old, it is good at one thing, and what you write in it is ordinary text.

More about it: [The lingua franca of LaTeX](https://increment.com/open-source/the-lingua-franca-of-latex/) in Increment, and the [TeX Users Group](https://www.tug.org).

## This is a personal project

I made this for myself. You are welcome to all of it, but it is not a product, and nobody promises that it works, that your files are safe with it, or that it will ever change in the direction you would like. Use it at your own risk, and keep backups.

**The best thing you can do is to make your own.** Fork it or clone it, tear out what you do not like, and tailor it until it fits you and nobody else. Another fox, other keys, another language: go ahead. You do not have to ask, and you do not have to tell anyone.

**Pull requests are not open.** Not because yours is not good, but because this one is mine and the next one should be yours.

### Licence

Free software under [0BSD](LICENSE), the most open licence there is: do whatever you want with the code, for any purpose, without conditions. You do not even have to say where it came from. There is no warranty, and the author takes no responsibility for what happens when it is used.

What it is built from has licences of its own, all of them free: [CodeMirror](https://codemirror.net), [codemirror-vim](https://github.com/replit/codemirror-vim), [Electron](https://www.electronjs.org), [node-llama-cpp](https://node-llama-cpp.withcat.ai) and [ripgrep](https://github.com/BurntSushi/ripgrep) (MIT), [PDF.js](https://mozilla.github.io/pdf.js/) (Apache 2.0), [ET Book](https://github.com/edwardtufte/et-book) (MIT), the [Go fonts](https://go.dev/blog/go-fonts) (BSD), and Literata, EB Garamond, IM Fell English, iA Writer Quattro, Courier Prime and Atkinson Hyperlegible (SIL Open Font License). The Swedish word list is made from [SALDO](https://spraakbanken.gu.se/en/resources/saldo) and the word statistics of [Språkbanken Text](https://spraakbanken.gu.se/en) at the University of Gothenburg (CC BY 4.0, changed), and the English one from [SCOWL](http://wordlist.aspell.net) by Kevin Atkinson. The licences of all of it, down to the smallest piece, are in `licences.txt` inside the program.

## Working on it

```sh
npm start          # build and run
npm run dev        # run, and reload when something changes
npm test           # the parts
npm run e2e        # the whole program, as a person would use it
npm run dist       # installers for this computer, in release/
npm run words      # the word lists for the spelling, from their sources
npm run icons      # after redrawing the fox
npm run pictures   # the pictures in this file, after changing something that can be seen
npm run demo       # the recording at the top
```

A tag such as `v0.5.0` has GitHub build the installers, and puts them in a release with what [CHANGELOG.md](CHANGELOG.md) says about that version.

[`locales`](locales) is everything the program says. [`src/shared`](src/shared) is what both sides know: settings, help, the model of formatted text. [`src/renderer`](src/renderer) is the window, an ordinary web page without any rights. [`src/main`](src/main) is the program around it, and [`api.ts`](src/shared/api.ts) is the only door between the two. Fox is drawn with a pen in [`fox-art.ts`](src/shared/fox-art.ts), and is not hard to redraw.

## Install

You need git and [Node.js](https://nodejs.org) 22 or later (on a Mac, `brew install node`). This builds the program for your own computer and installs it:

```sh
git clone https://github.com/bergsans/foxy-word.git
cd foxy-word
npm install
npm run app
```

| | Where it ends up | Start it from a terminal |
| --- | --- | --- |
| **macOS** | `/Applications/Foxy Word.app` | `foxy chapter.md` |
| **Windows** | An installer opens and asks where | |
| **Linux** | `~/.local/share/foxy-word`, with a menu entry | `foxy chapter.md` |

It takes a couple of minutes, and the program takes up about 300 MB (500 on Linux). To remove it, delete the program. Settings are in `~/.config/foxy-word` (Windows: `%APPDATA%\foxy-word`).

### To update it

```sh
foxy --update
```

This fetches what is new, tells you what that is, and builds it. If the program is open, it waits until you have quit it before it puts in the new one. Your texts and settings are left alone, and so are changes of your own in the folder that you built it in: if they stand in the way, it stops and says so. In Windows, write `git pull && npm install && npm run app` in that folder instead.

What has come with each version is in [CHANGELOG.md](CHANGELOG.md).

### From a terminal

```sh
foxy chapter.md letter.docx   # opens them, each with a tab
foxy new-essay.md             # a name that is not there begins a new text
foxy .                        # shows the folder in the file panel
foxy --version                # tells which version it is
```

It works in tmux too, and the terminal is free again at once. `npm run app` puts the command in the first of `~/.local/bin`, `~/bin`, `/opt/homebrew/bin` and `/usr/local/bin` that your terminal looks in, and tells you if it looks in none of them. If you have installed the program in some other way, the command lies inside it: `ln -s "/Applications/Foxy Word.app/Contents/Resources/foxy" /usr/local/bin/foxy`.

### Ready-made installers

If there is a [release](https://github.com/bergsans/foxy-word/releases), it has files to download: `.dmg` for macOS (`arm64` for Apple's own processors, `x64` for Intel), `.exe` for Windows, `.AppImage` and `.deb` for Linux.

They are not signed with a certificate, since this is nobody's business but ours. That means a warning the first time:

- **macOS** says that the program is damaged or cannot be checked. Drag it to Applications and run `xattr -dr com.apple.quarantine "/Applications/Foxy Word.app"`, or avoid the whole thing by building it yourself as above.
- **Windows** says "Windows protected your PC". Choose *More info* and then *Run anyway*.
- **Linux**: `chmod +x Foxy-Word-*.AppImage` and run it.
