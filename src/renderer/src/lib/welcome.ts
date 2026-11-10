/**
 * Pagina mostrata al primo avvio. È scritta nello stesso HTML che l'editor
 * sa leggere, quindi ogni esempio è un blocco vero e modificabile.
 */
export const WELCOME_HTML = String.raw`
<p>Quaderno è il tuo spazio per gli appunti dell'università: pagine annidate come in Notion, formule LaTeX, immagini e PDF da spostare e ridimensionare, e un lettore PDF pensato per studiare anche di notte. Tutto resta sul tuo computer, nella cartella <strong>Documenti\Quaderno</strong>.</p>
<div data-type="callout" data-emoji="💡"><p>Scrivi <code>/</code> in una riga vuota per aprire il menu dei blocchi: titoli, elenchi, formule, tabelle, immagini, PDF, blocchi a scomparsa…</p></div>
<h2>Materie ed esami</h2>
<p>Crea una <strong>materia</strong> dalla barra laterale (<strong>Materie → +</strong>): nasce con due cartelle, <strong>📘 Teoria</strong> ed <strong>📝 Esami</strong>. Trascina nella cartella Esami tutti i testi degli anni passati: ognuno ha la sua spunta e un bollino <em>Da fare</em>, <em>Da finire</em> o <em>Fatto</em>, e puoi filtrare la lista per bollino.</p>
<ul>
<li><p>La pagina della materia mostra quanti giorni mancano all'esame e a che punto sei con teoria ed esami.</p></li>
<li><p>Collega a ogni esame il PDF con la <strong>soluzione</strong> (anche in automatico, per nome del file) e la vedrai affiancata al testo.</p></li>
<li><p>Il <strong>timer</strong> in alto fa da Pomodoro o da simulazione d'esame a tempo, e tiene il conto delle ore di studio.</p></li>
</ul>
<h2>Formule matematiche</h2>
<p>Scrivi una formula fra due simboli di dollaro, per esempio <code>$e^{i\pi}+1=0$</code>, e diventa <span data-type="inline-math" data-latex="e^{i\pi}+1=0"></span>. Clicca su una formula per modificarla, con l'anteprima mentre scrivi.</p>
<p>Per una formula su una riga a sé scrivi <code>$$</code> e premi Invio:</p>
<div data-type="block-math" data-latex="\int_{-\infty}^{+\infty} e^{-x^2}\,dx = \sqrt{\pi}"></div>
<div data-type="block-math" data-latex="\nabla \times \mathbf{B} = \mu_0 \mathbf{J} + \mu_0 \varepsilon_0 \frac{\partial \mathbf{E}}{\partial t}"></div>
<p>Puoi anche incollare testo con formule copiato da ChatGPT, Claude, Wikipedia o da un file .tex: le parti fra <code>$…$</code>, <code>$$…$$</code>, <code>\(…\)</code> e <code>\[…\]</code> vengono convertite da sole.</p>
<h2>Immagini e PDF</h2>
<p>Trascina un'immagine o un PDF dentro la pagina, oppure incollali con <strong>Ctrl+V</strong>. Afferra i bordi per ridimensionarli e la maniglia <strong>⋮⋮</strong> che compare a sinistra di ogni blocco per spostarli dove vuoi. Le immagini si possono anche affiancare al testo, che scorre loro intorno.</p>
<p>Per disporre liberamente immagini, PDF, formule e schede di testo come su un tavolo, crea una <strong>Lavagna</strong> dal pulsante <strong>+</strong> nella barra laterale.</p>
<h2>Lettore PDF</h2>
<p>Importa un PDF dalla barra laterale (<strong>+ → PDF</strong>) o trascinalo nella finestra. Nel lettore trovi:</p>
<ul>
<li><p><strong>Inverti colori</strong>: una barra che porta il PDF da bianco a nero, con il testo chiaro.</p></li>
<li><p><strong>Luminosità</strong>: abbassa la luce del solo PDF, senza toccare lo schermo.</p></li>
<li><p>Evidenziatori a colori, ritaglio di un'area come immagine nelle note e ricerca nel testo (<strong>Ctrl+F</strong>).</p></li>
<li><p>Il pannello <strong>Note</strong> a destra, per prendere appunti mentre leggi, con i riferimenti cliccabili alle pagine.</p></li>
</ul>
<h2>Da fare</h2>
<ul data-type="taskList">
<li data-type="taskItem" data-checked="true"><p>Aprire Quaderno</p></li>
<li data-type="taskItem" data-checked="false"><p>Importare il primo PDF di una lezione</p></li>
<li data-type="taskItem" data-checked="false"><p>Provare la modalità notte del lettore</p></li>
</ul>
<details><summary>Esercizio: quanto vale la somma dei primi n numeri? (clicca per la soluzione)</summary><div data-type="detailsContent"><p>Per induzione si dimostra che <span data-type="inline-math" data-latex="\sum_{k=1}^{n} k = \frac{n(n+1)}{2}"></span>. I blocchi a scomparsa sono comodi per nascondere le soluzioni degli esercizi.</p></div></details>
<h2>Scorciatoie utili</h2>
<table>
<tr><th><p>Tasti</p></th><th><p>Azione</p></th></tr>
<tr><td><p>Ctrl+K</p></td><td><p>Cerca fra pagine e appunti</p></td></tr>
<tr><td><p>Ctrl+N</p></td><td><p>Nuova pagina</p></td></tr>
<tr><td><p>/</p></td><td><p>Menu dei blocchi</p></td></tr>
<tr><td><p>Ctrl+M</p></td><td><p>Trasforma il testo selezionato in formula</p></td></tr>
<tr><td><p>Ctrl+Shift+M</p></td><td><p>Nuova formula su riga a sé</p></td></tr>
<tr><td><p>Alt+← / Alt+→</p></td><td><p>Pagina precedente / successiva</p></td></tr>
</table>
<pre><code class="language-python">def fattoriale(n):
    return 1 if n &lt;= 1 else n * fattoriale(n - 1)</code></pre>
<p></p>
`
