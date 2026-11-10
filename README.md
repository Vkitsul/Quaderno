# Quaderno

Un'app desktop per gli appunti dell'università, nata per sostituire Notion: pagine annidate, formule LaTeX, immagini e PDF da spostare e ridimensionare, una lavagna libera e un lettore PDF con modalità notte.

Tutto resta sul tuo computer, in una normale cartella (`Documenti\Quaderno`), senza account e senza limiti di blocchi. Tenendo la cartella in Google Drive gli appunti restano sincronizzati fra Windows e Mac.

## Scaricare

Dalla pagina [Releases](https://github.com/Vkitsul/quaderno/releases/latest):

- **Windows**: `Quaderno-Setup-<versione>.exe` (si installa) oppure `Quaderno-Portable-<versione>.exe` (un solo file, senza installazione). L'app non è firmata digitalmente: la prima volta Windows SmartScreen mostra un avviso, scegli *Ulteriori informazioni → Esegui comunque*.
- **Mac** con processore Apple: `Quaderno-<versione>-mac-arm64.zip`, poi segui [Installare su Mac](#installare-su-mac-processore-apple-m1-m2-m3-m4).

## Cosa c'è dentro

### Materie, teoria ed esami
- Una **materia** per ogni esame da dare, creata dalla barra laterale (**Materie → +**), con due cartelle già pronte: **Teoria** ed **Esami**.
- Nelle cartelle si aggiungono PDF (anche 50 insieme, trascinandoli o scegliendo una cartella del computer), note e lavagne. Ognuno ha una **spunta** e un **bollino**: *Da fare*, *Da finire*, *Fatto*.
- Vista a lista con barra di avanzamento, **filtri per bollino**, ricerca per nome, ordinamento naturale ("Esame 2" prima di "Esame 10"), punteggio di ogni simulazione e tempo di studio.
- **Soluzioni**: a ogni esame si collega il PDF della soluzione, che si apre affiancato al testo. Con *Aggiungi → Abbina le soluzioni…* si scelgono tutte le soluzioni insieme e vengono abbinate agli esami in base alle cifre del nome (`Soluzione 15-01-2019.pdf` ↔ `Esame 2019-01-15.pdf`).
- **Pagina della materia**: giorni che mancano all'esame, esami fatti e teoria completata, ore di studio della settimana, cosa riprendere, prossimi esami da fare (con il pulsante *Simula*), più gli appunti liberi sulla materia.
- **Home**: tutte le materie a colpo d'occhio, cosa riprendere e le ore di studio degli ultimi sette giorni.
- **Timer di studio** nella barra in alto: *Pomodoro* (25 + 5 minuti), *Simulazione d'esame* (conto alla rovescia con la durata vera dell'esame; alla consegna chiede punteggio e bollino) e *Cronometro*. Il tempo si registra sulla pagina e sulla materia.

### Note (come Notion)
- Pagine e sottopagine in un albero nella barra laterale, trascinabili per riordinarle; preferiti, cestino, icone emoji.
- Menu **`/`** per inserire blocchi: titoli, elenchi, liste di cose da fare, citazioni, riquadri colorati, blocchi a scomparsa, codice con colori della sintassi, tabelle, immagini, PDF, divisori.
- Scorciatoie Markdown mentre scrivi: `# `, `## `, `- `, `1. `, `[] `, `> `, ` ``` `.
- Maniglia **⋮⋮** a sinistra di ogni blocco: trascinala per spostare il blocco, cliccala per eliminarlo, duplicarlo o trasformarlo.
- Barra di formattazione sulla selezione: grassetto, corsivo, sottolineato, barrato, codice, link, evidenziatore e colore del testo, apice e pedice.

### Formule LaTeX
- Scrivi `$x^2$` e diventa una formula nel testo; `$$` + Invio per una formula su riga a sé.
- Clic su una formula: si apre l'editor con **anteprima dal vivo** e una fila di simboli pronti (frazioni, integrali, sommatorie, matrici, lettere greche…).
- `Ctrl+M` trasforma il testo selezionato in formula.
- **Incolla intelligente**: il testo copiato da ChatGPT, Claude, Wikipedia o da un file `.tex` viene convertito da solo (`$…$`, `$$…$$`, `\(…\)`, `\[…\]`, `\begin{align}…`).
- Macro già pronte: `\R`, `\N`, `\Z`, `\Q`, `\C`, `\eps`, `\abs{x}`, `\norm{v}`.

### Immagini e PDF nelle note
- Trascina o incolla (`Ctrl+V`) immagini e PDF nella pagina.
- Ridimensionali dai bordi, allineali a sinistra, al centro o a destra, oppure mettili **affiancati al testo** che ci scorre intorno. Didascalie e visualizzazione a schermo intero.
- I PDF incorporati sono piccoli lettori sfogliabili, ridimensionabili in larghezza e altezza.

### Lavagna
Una pagina-tavolo infinita dove posizionare **liberamente** schede di testo (anche con formule), formule, immagini e PDF: si trascinano ovunque, si ridimensionano dagli angoli, si portano in primo piano. Doppio clic sullo sfondo per scrivere, `Ctrl+rotellina` per lo zoom.

### Lettore PDF
- **Inverti colori**: una barra che porta il PDF da bianco a nero con il testo chiaro; le immagini e i grafici mantengono le tinte naturali.
- **Luminosità**: una barra per abbassare la luce del solo PDF. Nelle regolazioni anche contrasto, tono caldo (seppia) e combinazioni pronte (Giorno, Notte, Notte morbida, Seppia).
- Miniature, indice del documento, ricerca nel testo (`Ctrl+F`), zoom (`Ctrl+rotellina`), rotazione, due pagine affiancate. Riapre il PDF all'ultima pagina letta.
- **Evidenziatori** in cinque colori, con commenti ed elenco di tutte le evidenziazioni.
- Pannello **Note** accanto al PDF: le note proprie del PDF o una qualsiasi nota del quaderno.
- **Nelle note**: il testo selezionato diventa una citazione con il riferimento cliccabile alla pagina (`📄 Lezione 3 · p. 12`).
- **Ritaglio** (forbici): trascina su una formula o un grafico e finisce nelle note come immagine ad alta risoluzione.
- Funziona anche con le scansioni (JBIG2, JPEG 2000) e con "Apri con → Quaderno" da Esplora risorse.

### Schede e finestre
- **Schede** in alto, come nel browser: `Ctrl+clic` o clic con la rotellina su una pagina la apre in una nuova scheda, `Ctrl+T` ne apre una vuota, `Ctrl+W` la chiude, `Ctrl+Maiusc+T` riapre l'ultima chiusa.
- Le schede si riordinano trascinandole. **Trascinata fuori dalla finestra**, una scheda diventa una finestra a sé; lasciata su un'altra finestra di Quaderno, passa lì. Anche `Maiusc+clic` su una pagina o "Sposta in una nuova finestra" (clic destro sulla scheda) aprono una finestra nuova.
- Esempio: l'esame in una finestra, la teoria nell'altra, affiancate sullo schermo.
- Una pagina è aperta in una sola scheda alla volta: riaprendola si va dove è già aperta. Le modifiche fatte in una finestra compaiono subito nelle altre; il timer di studio è uno solo per tutte.
- Tornando su una scheda la si ritrova com'era (il PDF alla stessa riga, non solo alla stessa pagina). Alla riapertura dell'app tornano finestre e schede della volta precedente.

### Il resto
- Ricerca rapida `Ctrl+K` in titoli, note, lavagne **e nel testo dei PDF** (apre il PDF alla pagina giusta, con la parola evidenziata).
- Importazione di PDF, file Markdown e dell'**esportazione di Notion** ("Markdown e CSV": pagine, sottopagine, immagini e database diventano pagine e tabelle).
- Esportazione di una nota in Markdown (formule comprese) e stampa / salvataggio in PDF.
- Tema chiaro, scuro o come il sistema; carattere moderno o classico per le note.

## Scorciatoie

| Tasti | Azione |
| --- | --- |
| `Ctrl K` | Cerca |
| `Ctrl N` | Nuova nota |
| `Ctrl \` | Mostra / nascondi la barra laterale |
| `Alt ←` / `Alt →` | Pagina precedente / successiva (nella scheda) |
| `Ctrl T` / `Ctrl W` | Nuova scheda / chiudi la scheda |
| `Ctrl Maiusc T` | Riapri la scheda chiusa |
| `Ctrl Tab` / `Ctrl Maiusc Tab` | Scheda successiva / precedente |
| `Ctrl 1…9` | Vai alla scheda (9 = l'ultima) |
| `Ctrl Maiusc N` | Nuova finestra |
| `Ctrl+clic` / rotellina | Apri in una nuova scheda |
| `Maiusc+clic` | Apri in una nuova finestra |
| `/` | Menu dei blocchi |
| `Ctrl M` | Formula nel testo |
| `Ctrl Maiusc M` | Formula su riga a sé |
| `Ctrl D` | Duplica il blocco |
| `Ctrl Maiusc ↑ / ↓` | Sposta il blocco |
| `Ctrl F` | Cerca nel PDF |
| `Ctrl +` / `Ctrl −` | Zoom del PDF |
| `←` / `→` | Pagina precedente / successiva del PDF |

## Installare su Mac (processore Apple: M1, M2, M3, M4)

1. Apri `Quaderno-<versione>-mac-arm64.zip` e trascina **Quaderno.app** in **Applicazioni**.
2. L'app non è firmata con un certificato Apple a pagamento, quindi la prima volta macOS la blocca. Apri il **Terminale** (Applicazioni → Utility) e incolla, uno alla volta:

   ```bash
   xattr -cr /Applications/Quaderno.app
   ```

   ```bash
   codesign --force --deep --sign - /Applications/Quaderno.app
   ```

   Il primo toglie il blocco sui file scaricati, il secondo firma l'app sul tuo Mac. Va fatto una volta per ogni nuova versione.
3. Apri Quaderno da Applicazioni o Launchpad.

Su Mac le scorciatoie usano ⌘ al posto di Ctrl (⌘K cerca, ⌘[ e ⌘] per indietro e avanti) e i PDF si possono aprire dal Finder con **Apri con → Quaderno**.

Per avere gli stessi appunti su Windows e Mac, tieni la cartella `Quaderno` in Google Drive (o OneDrive, iCloud Drive) e sceglila su ogni computer da **Impostazioni → Dati → Cambia…**. Da quel momento Quaderno resta sincronizzato: ciò che cambi su un computer compare da solo sull'altro dopo pochi secondi, anche nelle pagine aperte. Se la stessa pagina viene modificata su due computer nello stesso momento, resta l'ultima versione salvata.

## Dove sono i dati

Nella cartella `Documenti\Quaderno` (si può cambiare da **Impostazioni → Dati → Cambia…**, per esempio per tenerla in OneDrive o Google Drive e averla su più computer):

```
Quaderno/
  quaderno.json       formato della cartella
  meta/<id>.json      dati di ogni pagina (titolo, posizione, bollino…)
  pages/<id>.json     contenuto di ogni pagina
  search/<id>.txt     testo delle note per la ricerca
  assets/             immagini e PDF caricati (assets/meta/: nome e tipo di ognuno)
  pdftext/            testo dei PDF per la ricerca (si rigenera da solo)
  stats/<pc>.json     sessioni di studio registrate dal timer, un file per computer
```

Un file per ogni pagina permette di tenere la cartella in Google Drive e usarla da più computer insieme: ognuno controlla ogni pochi secondi cosa è cambiato e si aggiorna da solo. Le cartelle delle versioni fino alla 0.3 (`index.json`, `search.json`, `stats.json`) si convertono alla prima apertura e i file vecchi restano lì.

Per un backup basta copiare la cartella. Le preferenze (tema, impostazioni di lettura) restano invece su questo computer.

## Sviluppo

Servono Node.js 22 e npm.

```bash
npm install
```

```bash
npm run dev
```

avvia l'app desktop in sviluppo, con ricaricamento automatico.

```bash
npm run preview:ui
```

avvia la stessa interfaccia nel browser (http://localhost:5299); senza Electron i dati finiscono nell'archivio del browser (IndexedDB).

```bash
npm run dist
```

crea in `dist/` l'installer (`Quaderno-Setup-<versione>.exe`) e la versione portatile (`Quaderno-Portable-<versione>.exe`). L'app non è firmata digitalmente: al primo avvio Windows SmartScreen chiede conferma ("Ulteriori informazioni" → "Esegui comunque").

```bash
npm run pack:mac
```

crea, anche da Windows, `dist/Quaderno-<versione>-mac-arm64.zip` per i Mac con processore Apple: prende l'Electron ufficiale per macOS (verificato con i checksum pubblicati) e ci inserisce l'app, l'icona e le informazioni del pacchetto.

```bash
npm run dist:mac
```

da usare invece **su un Mac**: crea con electron-builder un `.dmg` e uno `.zip` già firmati "ad hoc" (al primo avvio basta tasto destro → Apri, o il comando `xattr` qui sopra).

```bash
npm run typecheck
```

controlla i tipi TypeScript di tutto il progetto.

### Struttura

- `src/main/` processo principale di Electron: finestre e sessione (`windows.ts`), archivio su disco condiviso da tutte le finestre (`vault.ts`), protocolli `app://` e `qasset://`.
- `src/preload/` il ponte (minimo) fra interfaccia e disco.
- `src/renderer/` l'interfaccia React: `editor/` (TipTap con le estensioni per formule, media, menu `/`, maniglia dei blocchi), `pdf/` (lettore basato su pdf.js), `pages/` (nota, PDF, lavagna), `store/` (stato con zustand).
- `src/shared/` tipi e canali IPC comuni.

Librerie principali: Electron, React, TipTap/ProseMirror, pdf.js, KaTeX, lowlight.
