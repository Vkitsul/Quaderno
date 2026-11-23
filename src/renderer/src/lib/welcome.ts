/**
 * Page shown at the first start. It is written in the same HTML the editor
 * can read, so every example is a real, editable block.
 */
export const WELCOME_HTML = String.raw`
<p>Quaderno is your space for university notes: nested pages like in Notion, LaTeX formulas, images and PDFs you can move and resize, and a PDF reader made for studying at night too. Everything stays on your computer, in the <strong>Documents\Quaderno</strong> folder.</p>
<div data-type="callout" data-emoji="💡"><p>Type <code>/</code> on an empty line to open the block menu: headings, lists, formulas, tables, images, PDFs, toggle blocks…</p></div>
<h2>Subjects and exams</h2>
<p>Create a <strong>subject</strong> from the sidebar (<strong>Subjects → +</strong>): it comes with two folders, <strong>📘 Theory</strong> and <strong>📝 Exams</strong>. Drag all the past exam papers into the Exams folder: each one gets its own checkbox and a <em>To do</em>, <em>In progress</em> or <em>Done</em> status, and you can filter the list by status.</p>
<ul>
<li><p>The subject page shows how many days are left until the exam and how far along you are with theory and exams.</p></li>
<li><p>Link each exam to the PDF with its <strong>solution</strong> (automatically too, by file name) and you will see it next to the text.</p></li>
<li><p>The <strong>timer</strong> at the top works as a Pomodoro or as a timed mock exam, and keeps count of your study hours.</p></li>
</ul>
<h2>Math formulas</h2>
<p>Write a formula between two dollar signs, for example <code>$e^{i\pi}+1=0$</code>, and it becomes <span data-type="inline-math" data-latex="e^{i\pi}+1=0"></span>. Click a formula to edit it, with a live preview as you type.</p>
<p>For a formula on a line of its own, type <code>$$</code> and press Enter:</p>
<div data-type="block-math" data-latex="\int_{-\infty}^{+\infty} e^{-x^2}\,dx = \sqrt{\pi}"></div>
<div data-type="block-math" data-latex="\nabla \times \mathbf{B} = \mu_0 \mathbf{J} + \mu_0 \varepsilon_0 \frac{\partial \mathbf{E}}{\partial t}"></div>
<p>You can also paste text with formulas copied from ChatGPT, Claude, Wikipedia or a .tex file: the parts between <code>$…$</code>, <code>$$…$$</code>, <code>\(…\)</code> and <code>\[…\]</code> are converted automatically.</p>
<h2>Images and PDFs</h2>
<p>Drag an image or a PDF into the page, or paste it with <strong>Ctrl+V</strong>. Grab the edges to resize it, and the <strong>⋮⋮</strong> handle that appears to the left of every block to move it wherever you like. Images can also sit next to the text, which flows around them.</p>
<p>To lay out images, PDFs, formulas and text cards freely, as on a desk, create a <strong>Canvas</strong> from the <strong>+</strong> button in the sidebar.</p>
<h2>PDF reader</h2>
<p>Import a PDF from the sidebar (<strong>+ → PDF</strong>) or drag it into the window. In the reader you will find:</p>
<ul>
<li><p><strong>Invert colors</strong>: a slider that takes the PDF from white to black, with light text.</p></li>
<li><p><strong>Brightness</strong>: dims only the PDF, without touching the screen.</p></li>
<li><p>Colored highlighters, snipping an area as an image into your notes, and text search (<strong>Ctrl+F</strong>).</p></li>
<li><p>The <strong>Notes</strong> panel on the right, to take notes while you read, with clickable references to the pages.</p></li>
</ul>
<h2>To do</h2>
<ul data-type="taskList">
<li data-type="taskItem" data-checked="true"><p>Open Quaderno</p></li>
<li data-type="taskItem" data-checked="false"><p>Import the first PDF of a lecture</p></li>
<li data-type="taskItem" data-checked="false"><p>Try the reader's night mode</p></li>
</ul>
<details><summary>Exercise: what is the sum of the first n numbers? (click for the solution)</summary><div data-type="detailsContent"><p>By induction one proves that <span data-type="inline-math" data-latex="\sum_{k=1}^{n} k = \frac{n(n+1)}{2}"></span>. Toggle blocks are handy for hiding the solutions of exercises.</p></div></details>
<h2>Useful shortcuts</h2>
<table>
<tr><th><p>Keys</p></th><th><p>Action</p></th></tr>
<tr><td><p>Ctrl+K</p></td><td><p>Search pages and notes</p></td></tr>
<tr><td><p>Ctrl+N</p></td><td><p>New page</p></td></tr>
<tr><td><p>/</p></td><td><p>Block menu</p></td></tr>
<tr><td><p>Ctrl+M</p></td><td><p>Turn the selected text into a formula</p></td></tr>
<tr><td><p>Ctrl+Shift+M</p></td><td><p>New formula on its own line</p></td></tr>
<tr><td><p>Alt+← / Alt+→</p></td><td><p>Previous / next page</p></td></tr>
</table>
<pre><code class="language-python">def factorial(n):
    return 1 if n &lt;= 1 else n * factorial(n - 1)</code></pre>
<p></p>
`
