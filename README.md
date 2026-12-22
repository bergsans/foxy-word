# Foxy Word

A quiet word processor with Vim keybindings, for Markdown and Word files, with a fox you can ask.

![Writing in Foxy Word](docs/normal.png)

It looks like something from Plan 9, sets type the way Edward Tufte would, and behaves like Vim. When you write, everything but the text goes away. It speaks English and Swedish.

| Acme | Ember | Slate |
| --- | --- | --- |
| ![Acme](docs/acme.png) | ![Ember](docs/ember.png) | ![Slate](docs/slate.png) |

- **Markdown or Word.** Choose when you start. DOC is a real `.docx`, with typefaces, headings, lists and indents. Whatever Foxy Word does not understand in a Word file is saved back exactly as it was. Saving as the other kind converts the text.
- **Vim, for real.** Modes, motions, text objects, registers, macros, `.`, `:%s`, `:%!`. Click in the text to write there, drag to mark something, and Caps Lock is Esc.
- **Formatting is grammar too.** `space b i w` makes a word bold, `space i i s` a sentence italic. In marked text, `B` and `I` are enough.
- **Shell scripts.** Send text through any command, as in Vim, or keep scripts of your own in a folder. The formatting follows along.
- **One clipboard**, shared with the computer, and a box that shows what you have copied.
- **Files and folders** in a panel that folds away.
- **A fox** who answers questions about the keys and the program, and about nothing else.
- **Nothing is lost.** Drafts are kept while you write, also when you never save.

![The first page](docs/start.png)

## Install

You need [Node.js](https://nodejs.org) 22 or later and git. This builds the program for your own computer and installs it:

```sh
git clone https://github.com/bergsans/foxy-word.git
cd foxy-word
npm install
npm run app
```

| | Where it ends up | Start it from a terminal |
| --- | --- | --- |
| **macOS** | `/Applications/Foxy Word.app` | `open -a "Foxy Word" chapter.md` |
| **Windows** | An installer opens and asks where | Start menu |
| **Linux** | `~/.local/share/foxy-word`, with a menu entry | `foxy-word chapter.md` |

To upgrade: `git pull && npm install && npm run app`. To remove it, delete the program. Settings are in `~/.config/foxy-word` (Windows: `%APPDATA%\foxy-word`).

### Ready-made installers

If there is a [release](https://github.com/bergsans/foxy-word/releases), it has files to download: `.dmg` for macOS (`arm64` for Apple's own processors, `x64` for Intel), `.exe` for Windows, `.AppImage` and `.deb` for Linux.

They are not signed with a certificate, since this is nobody's business but ours. That means a warning the first time:

- **macOS** says that the program is damaged or cannot be checked. Drag it to Applications and run `xattr -dr com.apple.quarantine "/Applications/Foxy Word.app"`, or avoid the whole thing by building it yourself as above.
- **Windows** says "Windows protected your PC". Choose *More info* and then *Run anyway*.
- **Linux**: `chmod +x Foxy-Word-*.AppImage` and run it.

## The first five minutes

Press `m` for Markdown or `d` for a Word document. Then:

| | |
| --- | --- |
| `i`, or click in the text | write |
| `Esc` or `Caps Lock` | back to normal mode |
| `space` | the menu, where the letter before each word is its key |
| `space e` | files and folders |
| `space y` | what you have copied |
| `space b i w` | bold: `b`, and then what. `iw` a word, `is` a sentence, `ip` a paragraph |
| `B`, `I` in marked text | bold, italic |
| `+`, `-` | larger and smaller. In marked text in a DOC, the size of the text itself |
| `space 1`, `space l`, `space q` | heading, list, quote |
| `ö`, `ä` | the paragraph above and below, on a Swedish keyboard |
| `:w chapter.docx` | save, in the format that the name says |
| `F1`, or click the fox | ask |

It starts in full screen. `F11` leaves it, and `set nofullscreen` in the settings file makes that permanent.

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

The program follows the language of the computer: Swedish if it is in Swedish, and otherwise English. `:set language=sv` or `:set language=en` decides for it.

Every word it says is in [`locales/en.json`](locales/en.json) and [`locales/sv.json`](locales/sv.json), in the format of [i18next](https://www.i18next.com/misc/json-format). Change what you like and run `npm run app` again. For another language, copy one of the files, translate it, and add it in [`i18n.ts`](src/shared/i18n.ts).

## The fox

![Asking the fox](docs/fox.png)

He can look up words in his list from the start. If you let him fetch a language model (once, 3.3 GB), he understands whole questions. The model is [Gemma 4 E2B](https://huggingface.co/google/gemma-4-E2B-it-qat-q4_0-gguf), which is open under the Apache 2.0 licence. It runs on your own computer, and neither questions nor texts leave it.

He only knows this program, and he cannot be talked into anything else. That does not depend on asking the model nicely: a grammar forces everything it produces to be the names of entries in [`help.ts`](src/shared/help.ts), and the window shows the text that is written for those entries in `locales/`. The model has no way of saying a word of its own, and it never sees your document.

`:set model=gemma-4-e4b` gives him a larger model. A GGUF file of your own, `ollama:name` or the address of a local server work too, behind the same gate.

## This is a personal project

I made this for myself. You are welcome to all of it, but it is not a product, and nobody promises that it works, that your files are safe with it, or that it will ever change in the direction you would like. Use it at your own risk, and keep backups.

**The best thing you can do is to make your own.** Fork it or clone it, tear out what you do not like, and tailor it until it fits you and nobody else. Another fox, other keys, another language: go ahead. You do not have to ask, and you do not have to tell anyone.

**Pull requests are not open.** Not because yours is not good, but because this one is mine and the next one should be yours.

### Licence

Free software under [0BSD](LICENSE), the most open licence there is: do whatever you want with the code, for any purpose, without conditions. You do not even have to say where it came from. There is no warranty, and the author takes no responsibility for what happens when it is used.

What it is built from has licences of its own, all of them free: [CodeMirror](https://codemirror.net), [codemirror-vim](https://github.com/replit/codemirror-vim), [Electron](https://www.electronjs.org) and [node-llama-cpp](https://node-llama-cpp.withcat.ai) (MIT), [ET Book](https://github.com/edwardtufte/et-book) (MIT), the [Go fonts](https://go.dev/blog/go-fonts) (BSD), and Literata, EB Garamond, IM Fell English, iA Writer Quattro, Courier Prime and Atkinson Hyperlegible (SIL Open Font License).

## Working on it

```sh
npm start          # build and run
npm run dev        # run, and reload when something changes
npm test           # the parts
npm run e2e        # the whole program, as a person would use it
npm run dist       # installers for this computer, in release/
npm run icons      # after redrawing the fox
```

[`locales`](locales) is everything the program says. [`src/shared`](src/shared) is what both sides know: settings, help, the model of formatted text. [`src/renderer`](src/renderer) is the window, an ordinary web page without any rights. [`src/main`](src/main) is the program around it, and [`api.ts`](src/shared/api.ts) is the only door between the two. The fox is drawn with a pen in [`fox-art.ts`](src/shared/fox-art.ts). He is not hard to redraw.
