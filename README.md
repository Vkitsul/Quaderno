# Quaderno

A desktop app for university notes, built to replace Notion: nested pages, LaTeX formulas, images and PDFs you can move and resize, a free-form canvas and a PDF reader with a night mode.

Everything stays on your computer, in a normal folder (`Documents\Quaderno`), with no account and no block limits. Keep the folder in Google Drive and your notes stay in sync between Windows and Mac.

## Download

From the [Releases](https://github.com/Vkitsul/quaderno/releases/latest) page:

- **Windows**: `Quaderno-Setup-<version>.exe` (installs the app) or `Quaderno-Portable-<version>.exe` (a single file, no installation). The app is not digitally signed: the first time, Windows SmartScreen shows a warning; choose *More info → Run anyway*.
- **Mac** with Apple silicon: `Quaderno-<version>-mac-arm64.zip`, then follow [Installing on Mac](#installing-on-mac-apple-silicon-m1-m2-m3-m4).

## Features

### Subjects, theory and exams
- One **subject** for each exam to take, created from the sidebar (**Subjects → +**), with two ready-made folders: **Theory** and **Exams**.
- Add PDFs to the folders (even 50 at once, by dragging them or choosing a folder on your computer), notes and canvases. Each one has a **checkbox** and a **status**: *To do*, *In progress*, *Done*.
- List view with a progress bar, **status filters**, search by name, natural sorting ("Exam 2" before "Exam 10"), the score of each mock exam and the study time.
- **Solutions**: link each exam to the PDF of its solution, which opens next to the text. *Add → Match solutions…* picks all the solutions at once and matches them to the exams by the digits in their names (`Solution 15-01-2019.pdf` ↔ `Exam 2019-01-15.pdf`).
- **Subject page**: days left until the exam, exams done and theory completed, study hours this week, what to pick up again, next exams to do (with a *Simulate* button), plus free notes about the subject.
- **Home**: the guided courses together, with a calendar of the whole exam session; then the other subjects, what to pick up again and the study hours of the last seven days.
- **Study timer** in the top bar: *Pomodoro* (25 + 5 minutes), *Mock exam* (a countdown with the real length of the exam; when you hand in, it asks for the score and the status) and *Stopwatch*. The time is recorded on the page and on the subject.

### Guided course
- A **study plan** for a subject, built from a **course pack** (a `.course.json` file): units with a lesson, key points, common traps, a quiz and links to the right pages of your PDFs, plus the course's past exams mapped to the units they test.
- Import it from the subject menu (**⋯ → Import guided course…**) or from the subject page. Then, in the course's **Settings** tab, **Import … missing files from the course folder…** brings the textbook, slides and past exams into the subject; they are matched to the pack by file name.
- **One plan for every course**: the daily study time and the rest days are shared by all the exams ahead, so the courses never ask for more hours than you have. The calendar in the Home shows what each day holds, the exams and what you have done; today's activities start from there.
- The **official solutions** named by a course pack are linked to their past exams by themselves, as soon as both PDFs are in the subject.
- Set the **exam date** and the daily study time: the plan spreads new units, spaced reviews and timed **mock exams** (real past exams, newest first) up to the day before the exam.
- After every lesson, review or mock exam you say **how it went** (Easy / Fine / Hard / Very hard, and for exams which exercises you solved): the plan is recomputed, so what went badly comes back sooner and the weakest units get extra reviews.
- **Today**, **Plan**, **Units** (status and mastery of each one), **Mock exams** and **Settings** (with the history) in one page; the readiness score weighs each unit by how often it comes up in the exams.
- **Everything is linked**: the concepts of the pack's glossary are underlined in lessons, key points and solutions; hover one for its definition, the unit that teaches it and the book pages. A wrong quiz answer suggests the pages to go over again. In the textbook and in past exam PDFs the **Course** panel shows which units cover the page you are reading, or which units each exercise needs.
- `Ctrl+K` also finds glossary terms and units of your courses, and opens the lesson.
- **Practice** tab: **My mistakes** collects every question you got wrong, until you answer it right twice in a row on different days; **Flashcards** of the glossary come back after 1, 3, 7 and 16 days (new terms arrive once their unit is studied).
- A lesson is read **a section at a time**, with an outline and a question now and then to check you are following; then come the compact **exam sheet**, the past exam exercises and the quiz.
- In a lesson, select a sentence and **Highlight** it, and write **your notes** on the unit: both come back at every review.
- During a mock exam each exercise shows its share of the time (by points): start the clock of the exercise you are working on, in the course or in the Course panel of the exam PDF. An exercise solved far beyond its time counts as a topic to speed up in the plan.
- **Guided exercises** follow every lesson: one step at a time, with a hint, the answer and the reason behind it; you say how each step went, and what you could not do comes back.
- **I don't get this**, under each part of a lesson and each step of an exercise, saves a **doubt**: the unit comes back the next day starting from there, and *Copy the question* prepares the text to ask a teacher or an assistant.
- **If the exam were today**: an estimate of your grade on a scale from 0 to 30, with the pass mark and how much it moved in the last week. **Where the points are** draws each unit as wide as its points in the recent exams and filled by what you know.
- **What do I do now?** Say how long you have (15 minutes, 1 hour…) and Home picks the activities of today that fit. Below, every exam on one line: the grade, the units and the study time of each day up to the exam.
- Single **exam exercises** fill the days between one mock exam and the next, and a review counts only if you answer at least three questions. Any day of the calendar can be **taken off**, and each course can get more or less of the shared time.
- **Exam week**: in the last seven days the plan opens every day with your mistakes and the flashcards, puts a mock exam every other day and starts only the topics that come up often.
- **Stats** tab: for each unit the estimated mastery, the quiz average, the results and the pace on exam exercises, the open mistakes and the time studied, sorted by the points at stake; the three units where you lose the most points come first.
- Every lesson ends with the **past exam exercises** that need the unit: open the exam at the right page with *Try it*, check the worked solution, and record how it went (Solved / Partly / Not solved). The result feeds the plan and the stats.
- **F2** shows the subject's **cheat sheet** over any page of it, and F2 again hides it (it reopens where you left it). The cheat sheet is the one named by the course pack, or a PDF of the subject called like one; pick another from its title bar.
- Everything works offline: packs are plain data files, nothing is sent anywhere.

### Notes (like Notion)
- Pages and subpages in a tree in the sidebar, which you can drag to reorder; favorites, trash, emoji icons.
- **`/`** menu to insert blocks: headings, lists, to-do lists, quotes, colored callouts, toggle blocks, code with syntax colors, tables, images, PDFs, dividers.
- Markdown shortcuts while typing: `# `, `## `, `- `, `1. `, `[] `, `> `, ` ``` `.
- **⋮⋮** handle to the left of every block: drag it to move the block, click it to delete, duplicate or transform it.
- Formatting bar on the selection: bold, italic, underline, strikethrough, code, link, highlighter and text color, superscript and subscript.

### LaTeX formulas
- Type `$x^2$` and it becomes an inline formula; `$$` + Enter for a formula on its own line.
- Click a formula: the editor opens with a **live preview** and a row of ready-made symbols (fractions, integrals, sums, matrices, Greek letters…).
- `Ctrl+M` turns the selected text into a formula.
- **Smart paste**: text copied from ChatGPT, Claude, Wikipedia or a `.tex` file is converted automatically (`$…$`, `$$…$$`, `\(…\)`, `\[…\]`, `\begin{align}…`).
- Ready-made macros: `\R`, `\N`, `\Z`, `\Q`, `\C`, `\eps`, `\abs{x}`, `\norm{v}`.

### Images and PDFs in notes
- Drag or paste (`Ctrl+V`) images and PDFs into the page.
- Resize them from the edges, align them left, center or right, or place them **next to the text**, which flows around them. Captions and full-screen view.
- Embedded PDFs are small readers you can browse, resizable in width and height.

### Canvas
An infinite desk-like page where you place text cards (with formulas too), formulas, images and PDFs **anywhere**: drag them around, resize them from the corners, bring them to the front. Double-click the background to write, `Ctrl+wheel` to zoom.

### PDF reader
- **Invert colors**: a slider that takes the PDF from white to black with light text; images and charts keep their natural hues.
- **Brightness**: a slider that dims only the PDF. The adjustments also include contrast, warm tone (sepia) and ready-made combinations (Day, Night, Soft night, Sepia).
- Thumbnails, document outline, text search (`Ctrl+F`), zoom (`Ctrl+wheel`), rotation, two pages side by side. Reopens the PDF at the last page read.
- **Highlighters** in five colors, with comments and a list of all the highlights.
- **Notes** panel next to the PDF: the PDF's own notes or any note of the notebook.
- **To notes**: the selected text becomes a quote with a clickable reference to the page (`📄 Lecture 3 · p. 12`).
- **Snip** (scissors): drag over a formula or a chart and it lands in the notes as a high-resolution image.
- Works with scans too (JBIG2, JPEG 2000) and with "Open with → Quaderno" from File Explorer.

### Tabs and windows
- **Tabs** at the top, as in a browser: `Ctrl+click` or middle-click a page to open it in a new tab, `Ctrl+T` opens an empty one, `Ctrl+W` closes it, `Ctrl+Shift+T` reopens the last closed one.
- Drag tabs to reorder them. **Dragged out of the window**, a tab becomes a window of its own; dropped on another Quaderno window, it moves there. `Shift+click` on a page or "Move to New Window" (right-click on the tab) also open a new window.
- Example: the exam in one window, the theory in the other, side by side on the screen.
- A page is open in one tab at a time: opening it again takes you to where it is already open. Changes made in one window show up right away in the others; there is a single study timer for all of them.
- Going back to a tab finds it as you left it (the PDF at the same line, not just the same page). When the app reopens, the windows and tabs of the previous session come back.

### Everything else
- Quick search `Ctrl+K` in titles, notes, canvases **and the text of PDFs** (opens the PDF at the right page, with the word highlighted).
- Import of PDFs, Markdown files and **Notion's export** ("Markdown & CSV": pages, subpages, images and databases become pages and tables).
- Export a note to Markdown (formulas included) and print / save it as PDF.
- Light, dark or system theme; modern or classic font for notes.

## Shortcuts

| Keys | Action |
| --- | --- |
| `Ctrl K` | Search |
| `Ctrl N` | New note |
| `Ctrl \` | Show / hide the sidebar |
| `Alt ←` / `Alt →` | Previous / next page (in the tab) |
| `Ctrl T` / `Ctrl W` | New tab / close the tab |
| `Ctrl Shift T` | Reopen the closed tab |
| `Ctrl Tab` / `Ctrl Shift Tab` | Next / previous tab |
| `Ctrl 1…9` | Go to tab (9 = the last one) |
| `Ctrl Shift N` | New window |
| `Ctrl+click` / middle click | Open in a new tab |
| `Shift+click` | Open in a new window |
| `/` | Block menu |
| `Ctrl M` | Inline formula |
| `Ctrl Shift M` | Formula on its own line |
| `Ctrl D` | Duplicate the block |
| `Ctrl Shift ↑ / ↓` | Move the block |
| `Ctrl F` | Search in the PDF |
| `Ctrl +` / `Ctrl −` | PDF zoom |
| `←` / `→` | Previous / next PDF page |

## Installing on Mac (Apple silicon: M1, M2, M3, M4)

1. Open `Quaderno-<version>-mac-arm64.zip` and drag **Quaderno.app** into **Applications**.
2. The app is not signed with a paid Apple certificate, so the first time macOS blocks it. Open **Terminal** (Applications → Utilities) and paste, one at a time:

   ```bash
   xattr -cr /Applications/Quaderno.app
   ```

   ```bash
   codesign --force --deep --sign - /Applications/Quaderno.app
   ```

   The first removes the block on downloaded files, the second signs the app on your Mac. Do it once for every new version.
3. Open Quaderno from Applications or Launchpad.

On Mac the shortcuts use ⌘ instead of Ctrl (⌘K searches, ⌘[ and ⌘] go back and forward) and PDFs can be opened from Finder with **Open With → Quaderno**.

To have the same notes on Windows and Mac, keep the `Quaderno` folder in Google Drive (or OneDrive, iCloud Drive) and choose it on every computer from **Settings → Data → Change…**. From then on Quaderno stays in sync: what you change on one computer shows up on the other by itself after a few seconds, open pages included. If the same page is changed on two computers at the same moment, the last saved version wins.

## Where the data lives

In the `Documents\Quaderno` folder (it can be changed from **Settings → Data → Change…**, for example to keep it in Google Drive and have it on several computers):

```
Quaderno/
  quaderno.json       folder format
  meta/<id>.json      data of each page (title, position, status…)
  pages/<id>.json     content of each page
  search/<id>.txt     note text, for search
  assets/             uploaded images and PDFs (assets/meta/: name and type of each)
  pdftext/            PDF text, for search (regenerated automatically)
  stats/<pc>.json     study sessions recorded by the timer, one file per computer
```

One file per page lets you keep the folder in Google Drive and use it from several computers together: each one checks every few seconds what has changed and updates itself. Folders from versions up to 0.3 (`index.json`, `search.json`, `stats.json`) are converted when first opened, and the old files stay where they are.

To make a backup, just copy the folder. Preferences (theme, reading settings) stay on each computer instead.

## Development

Requires Node.js 22 and npm.

```bash
npm install
```

```bash
npm run dev
```

starts the desktop app in development mode, with automatic reloading.

```bash
npm run preview:ui
```

starts the same interface in the browser (http://localhost:5299); without Electron the data goes to the browser's storage (IndexedDB).

```bash
npm run dist
```

creates the installer (`Quaderno-Setup-<version>.exe`) and the portable version (`Quaderno-Portable-<version>.exe`) in `dist/`. The app is not digitally signed: at the first start Windows SmartScreen asks for confirmation ("More info" → "Run anyway").

```bash
npm run pack:mac
```

creates `dist/Quaderno-<version>-mac-arm64.zip` for Macs with Apple silicon, even from Windows: it takes the official Electron for macOS (verified with the published checksums) and puts the app, the icon and the package information into it.

```bash
npm run dist:mac
```

to use **on a Mac** instead: electron-builder creates a `.dmg` and a `.zip` already signed "ad hoc" (at the first start a right click → Open is enough, or the `xattr` command above).

```bash
npm run typecheck
```

checks the TypeScript types of the whole project.

```bash
npm test
```

checks the shared study plan and how lessons are split into sections.

### Course packs

The format is described by the types in `src/shared/course.ts`. In a lesson every `### ` heading starts a section, a `<details class="exam-sheet">` becomes the exam sheet, and figures are inline `<figure><svg>…</svg></figure>` with no blank lines inside. A quiz question with `after`, set to the exact text of a heading, is asked right after that section. A unit's `drills` are its guided exercises: a prompt, the steps (`ask`, `hint`, `answer`, `why`) and a `recipe` to remember. The `courses/` folder is ignored by git, for your own packs.

### Structure

- `src/main/` Electron's main process: windows and session (`windows.ts`), the vault on disk shared by all windows (`vault.ts`), changes coming from other computers (`sync.ts`), "Open with" on Windows (`fileAssociation.ts`), the `app://` and `qasset://` protocols.
- `src/preload/` the (minimal) bridge between the interface and the disk.
- `src/renderer/` the React interface: `editor/` (TipTap with the extensions for formulas, media, the `/` menu, the block handle), `pdf/` (reader based on pdf.js), `pages/` (note, PDF, canvas, folder, subject, home), `store/` (state with zustand).
- `src/shared/` common types and IPC channels.

Main libraries: Electron, React, TipTap/ProseMirror, pdf.js, KaTeX, lowlight.
