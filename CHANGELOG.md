# What is new

The newest version comes first. `foxy --update` fetches it, and tells what has come since the one that you have.

## 0.6.0, 28 December 2026

Text and pictures to the left, in the middle and to the right, in every format.

- **Alignment in Markdown and LaTeX too**, and not only in Word documents. `space a c` puts a paragraph or a heading in the middle, `space a r` to the right, and `space a l` back to the left. On a Mac `Cmd+E`, `Cmd+R` and `Cmd+L` do the same. In Markdown it is written as `<div align="center">`. It stays when a text is saved in another format, and in PDFs.
- **Pictures can be put in.** `space P` chooses one, `:picture hat.jpg` takes it by its name, and you can drop it in the text or paste it. In a Word document it is in the file, and beside a text in Markdown or LaTeX it is a file of its own.
- **Markdown shows its pictures**, where the text mentions them. On that line, the words are there as well.
- **Larger and smaller** with `+` and `-` when you are on a picture, or with `:picture 40%`. In a Word document you can also pull at its corner.
- **Pictures come along** when a text is saved in another format or as a PDF, and when they are copied to another text or another program. One that is taken out of a Word document is not left in the file.
- Paragraphs that get their place from a style in a Word file, such as titles in the middle, are shown there.
- A PDF that is made without LaTeX has white margins in the dark themes too. They were black.
- An empty line that is copied with `yy` or cut with `dd` is a line when it is put in, and does not break the one that you are on.
- Pictures, addresses and HTML do not count as words.

## 0.5.3, 27 December 2026

- **An empty row is always a line**, with a number of its own, and so is the text after it. 0.5.2 only did this with Word files that Foxy Word had saved as `.docx`. Now it is the same with `.doc`, `.rtf` and files from other programs. The file itself is as it was until you save it. A list item can still have empty rows in it.
- A text that is saved as `.doc` or `.rtf` looks the same when it is opened again. Before, it could get space between the paragraphs that was not there when it was written.

## 0.5.2, 27 December 2026

Several lines that had become one, with a single number in the margin.

- **What looks like a line is one.** Text from other programs, where nothing but line breaks came between the paragraphs, became a single paragraph when it was pasted. Now each of them is a line, in Markdown and in Word documents.
- **Texts that already have this** are put right when they are opened: Markdown, Word files that Foxy Word has saved, and what has not been saved yet. In a Word file from another program, `:%s/\u2028/\n/g` does it.
- `Shift+Return` still makes a line break inside a paragraph in a Word document. Twice begins a new paragraph.
- `.` repeats dashes and ellipses as they were written. Before, `a--b` was repeated as `a-–b`.
- Hyphens and spaces that nobody can see are left out of what is pasted.

## 0.5.1, 26 December 2026

Copying and pasting between Foxy Word and other programs, which did not work as it should.

- **Paste** (`Cmd+V`) takes the place of what is marked, and leaves you in the mode that you were in. Before, it ended up beside what was marked, or in the middle of a word, and you were writing.
- **Formatted text becomes Markdown** in a Markdown text: headings, bold and italic words, links, lists and quotes. In a Word document it keeps its form, as before, and now lists from Word do too.
- **Markdown becomes formatted text** in other programs, and in a Word document here. Programs that only take text get it as it is written.
- `p` always gives what was copied last, also when it was copied without leaving the window, with a clipboard manager for example. `"+p` and `"*p` work.
- What you change with `c`, or delete a letter at a time with `x`, stays in Vim’s registers. It does not push out what you copied in another program: `ciw` and then Paste puts that in place of the word.
- Several paragraphs from another program get lines of their own, and are not put into the middle of a word.
- **Paste Without Formatting**: `Cmd+Shift+V` on a Mac, and a right click everywhere.
- An address that is pasted on marked words becomes a link.
- Text that is dragged, or dropped from another program, keeps its form.
- What a password manager puts on the clipboard does not end up in the box of copies by itself.
- `dd` on the last line, and `dG`, take whole lines. There is no empty line left, and none too many when they are pasted.
- `---` in a Markdown table stays three hyphens.

## 0.5.0, 26 December 2026

- **Footnotes.** `space N` puts one in after the word you are on, and leads back to the text when you have written it. In a Word file it is written at the foot of the page, and in Markdown and LaTeX in the text. Notes stay notes when a text is saved in another format.
- **Two texts beside each other.** `:vs letter.md` opens another text to the right, and `:vs` by itself shows the same one twice. `Ctrl+W` and then `h`, `l` or `w` goes between them, as in Vim.
- **Whole sections can be moved.** On a heading, `Option+↑` and `Option+↓` (`Alt` elsewhere) take everything under it along.
- **`K` looks up a word**: at svenska.se if it is Swedish, and otherwise in the dictionary on a Mac, or in Wiktionary. `keywordprg` chooses another dictionary.
- **The first page knows Vim.** `:e`, `:grep` and `space` work there too, and `j`, `k` and Return choose among what is on it.
- **Tab fills in names** after `:e` and the other commands that take one: files and folders, and also settings, scripts and the texts that are open.
- **The program begins on the first page**, and not in the text from the last time. `1` opens that one, and `set resume` brings back everything that was open.
- **`foxy --update`** fetches the newest version, builds it, and puts it in the place of the old one.
- Notes in Markdown look like notes, with a small raised number.
- When a new text is saved under a name only, you are told which folder it went to.
- `u` takes back in one step what a command such as `ciw` or `o` did and what you wrote there, as in Vim.

## 0.1.0, 24 December 2026

The first version.

- Markdown, Word (`.docx`, `.doc` and `.rtf`) and LaTeX, with Vim's keys. While you write there is only the text.
- PDFs that open as LaTeX, and are made anew each time you save.
- Spelling in Swedish and British English at once, and grammar when you ask for it.
- A fox who answers questions about the keys, with a language model on your own computer.
- Several files with tabs, a list of the headings, `:grep` through all the texts in a folder, and what you have changed since you saved.
- Files and folders in a panel, a box with what you have copied, shell scripts, three themes, and settings in a file like a vimrc.
- English and Swedish, and `foxy` in the terminal.
