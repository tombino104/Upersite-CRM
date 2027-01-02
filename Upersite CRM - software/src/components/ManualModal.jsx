import React, { useEffect, useMemo, useRef, useState } from 'react';
import { APP_VERSION, formatVersionDisplay } from '../utils/version';

// Manuale d'uso del CRM (Impostazioni → Manuale d'uso). Il testo usa una sintassi minima:
// "### " sottotitolo, "- " elenco, "1. " passi numerati, "> " riquadro consiglio, **grassetto**, `codice`.

const SECTIONS = [
    {
        id: 'avvio', group: 'inizio', icon: '🚀', title: 'Avvio, accesso e sicurezza',
        text: `
Il CRM gira sul tuo server e si apre dal browser: i dati restano tuoi, cifrati sul tuo disco e mai su servizi esterni (tranne il testo che invii alle funzioni AI). Apri l'indirizzo del tuo server (per esempio quello di Tailscale) e accedi con la password master. Se il server era spento o riavviato, o non lo usi da molte ore, il CRM ti chiede di nuovo la password.

### Password master
Al primo avvio crei la **password master**. È l'unica chiave del CRM e cifra anche le password della sezione Accessi dei clienti. Non è salvata da nessuna parte in chiaro.
- Dopo il tempo di inattività scelto nelle Impostazioni (di base 5 minuti) il CRM si blocca e chiede di nuovo la password.
- Menu **⋯ → Blocca CRM** lo blocca subito (pausa pranzo).
- Menu **⋯ → Termina sessione di lavoro** fa un **backup completo** e poi blocca: usalo a fine giornata.

### Touch ID e Face ID
Su Mac e iPhone puoi entrare con l'impronta o il volto. Apri il CRM dal suo indirizzo https, vai in **Impostazioni → Sicurezza**, scrivi la password e premi **Attiva Touch ID / Face ID su questo dispositivo**. Si fa una volta per ogni dispositivo.
- Nella schermata di accesso, anche dopo il blocco, compare **Accedi con Touch ID / Face ID**. La password funziona sempre.
- La password serve ancora per la sezione Accessi, le eliminazioni, il ripristino e le altre conferme.
- Dalla stessa pagina puoi rimuovere un dispositivo. Cambiando o reimpostando la password vengono rimossi tutti: riattivali.
- Con un indirizzo http (per esempio quello della rete di casa) il pulsante non compare: lo impone il browser.

> Password dimenticata: dal computer su cui gira il server esegui \`npm run reset-password\` (con Docker: \`docker exec upersite-crm node server/reset-password.js\`) e riapri il CRM. Ne crei una nuova e i clienti restano (il file dati è cifrato: non si modifica a mano); le password della sezione Accessi però tornano leggibili solo reimpostando la password di prima.
`,
    },
    {
        id: 'home', group: 'inizio', icon: '🏠', title: 'Schermata principale',
        text: `
### Barra in alto
- **«X clienti ▾»** accanto al nome: elenco rapido dei clienti. Le icone accanto aprono il **profilo utente** e il **calendario** (scadenze, todo e eventi).
- **Ricerca** (premi **Spazio** per andarci): cerca per nome, azienda, email, pacchetto e **tag** (clicca un tag nel menu che compare, oppure scrivi \`#tag\`).
- **Filtra task**: tutti i todo di tutti i clienti, filtrabili per cliente e priorità (Fai subito, Pianifica, Delega, Elimina) ed esportabili.
- **Ticket dashboard**: tutti i ticket aperti; il numero rosso indica quanti.
- **🔔 Notifiche**: todo in scadenza oggi o scaduti, rate scadute o in scadenza nei prossimi 3 giorni.
- **Tag**: gestione dei tag usati per raggruppare i clienti.
- **Kanban / Lista**: due modi di vedere i clienti. Nella Kanban trascini un cliente tra Prospect, In lavorazione, Sospeso e Completato.
- **+ Nuovo cliente** e il menu **⋯** (Impostazioni, Termina sessione, Blocca CRM).

### Riquadri dei numeri
Clic su **Clienti** apre la tabella dati (filtrabile); su **Incassato / Da incassare** i grafici dei guadagni; su **Transazioni recenti** gli ultimi pagamenti; su **Rate scadute** l'elenco da sollecitare.

### Barra degli strumenti in basso
Su computer è la barra in basso a sinistra; sul telefono è la barra di navigazione in fondo allo schermo (i primi 4 pulsanti, gli altri nel menu ⋯ «Altro»). Ordine e menu si scelgono in Impostazioni → Pulsanti.
- **Automazioni**
- **Monitoraggio** dei siti (UptimeRobot)
- **Panoramica business** (liquidità, crediti aperti, produzione, qualità dei dati)
- **Calcolatore preventivi**
- **Calcolatore ROI** (quanto ti rende ogni lavoro)
- **Statistiche** (come stai lavorando e i totali di sempre: incassi, clienti, record)
- **Pipeline prospect** (trattative in corso)
- **Email** (la posta con i clienti, a tutto schermo; il numero rosso indica quelle da leggere o da controllare)
- **Mappa attività** (chi contattare nella tua zona)
- **Archivio clienti**
- **Cassetta degli attrezzi**
- Il fumetto in basso a destra apre l'**Assistente AI**, che conosce i tuoi clienti e risponde alle domande
`,
    },
    {
        id: 'cliente', group: 'lavoro', icon: '👤', title: 'La scheda cliente',
        text: `
Clic su un cliente per aprire la scheda. Le modifiche ai campi si salvano con **Salva** (se chiudi senza salvare te lo chiede). Logo, preventivi, ore lavorate e configurazione del calcolatore invece si salvano subito. Foto e documenti si aprono sopra al CRM: **Esc** o ✕ per chiuderli (se hai cliccato dentro un PDF, usa ✕).

### In alto
- Clic sul riquadro colorato, o trascinaci sopra un'immagine, per mettere il **logo** o una foto del cliente. Si vede anche nelle liste e nella posta.
- ⏱️ apre le **Ore lavorate**; il globo apre il sito del cliente; il pallino di stato mostra se il sito è online (se collegato al Monitoraggio).

### Le schede
- **Generale**: nome, azienda, contatti (anche più email con «+ Aggiungi email»), stato, pacchetto, sito, tag.
- **Configurazione**: i preventivi fatti con il calcolatore, uno per casella (tre prezzi = un riquadro solo), con **+ Aggiungi preventivo** (vedi «Calcolatore preventivi»).
- **Pagamenti**: importo del preventivo, rate (anche con lo strumento «rate avanzate» che divide l'importo con acconto e arrotondamenti), stato di ogni rata e i **preventivi** PDF/Word del cliente con lo stato In attesa / Accettato / Rifiutato.
- **Email**: la posta con questo cliente, per leggere e scrivere senza uscire dalla scheda.
- **Accessi**: credenziali del cliente (servizio, utente, password), cifrate con la password master. La sezione si sblocca inserendo la password.
- **Link**: link utili con etichetta e nota.
- **Note**: note in **Markdown** con anteprima dal vivo (come Obsidian): scrivi # Titolo, **grassetto**, - elenchi, - [ ] checklist e si formattano mentre scrivi; i simboli riappaiono dove sta il cursore. Digita **/** per i comandi, **[[** per collegare note e file, incolla o trascina un'immagine per inserirla. Negli elenchi numerati **Tab** crea il sotto-numero (2.1, poi 2.2.1, massimo tre livelli) e **Maiusc+Tab** torna indietro. Passa il mouse su un link (o toccalo, da telefono) per vedere l'**anteprima della pagina** senza uscire dal CRM; Cmd/Ctrl + clic lo apre fuori. A destra c'è l'indice dei titoli. Cartelle, ricerca, filtri rapidi e **grafo delle note** come prima; l'AI è nel pulsante **AI** della barra (sul testo selezionato o su tutta la nota).
- **To-Do**: attività con scadenza, sotto-task, ricorrenza (ogni settimana, mese, 3/6 mesi, anno), priorità e collegamenti a note e file. I todo dei clienti «Completato» spariscono dagli elenchi generali.
- **Sito**: a che punto è il sito. **Checklist**: step e sottostep con la percentuale; clic sul testo per cambiarlo, Invio per aggiungerne un altro, Tab per metterlo dentro quello sopra, «…» per nota, email e spostamenti. Uno step collegato a un modello di email si segna da solo quando quell'email parte. Quello che a un cliente non riguarda lo segni «Non serve»: resta, ma non conta nella percentuale. Da «Altro» incolli una lista da Obsidian (Markdown) o la esporti, cambi il modello per tutti e porti nella scheda solo gli step nuovi del modello, senza perdere le spunte. **Struttura**: le pagine del sito su una mappa; doppio clic per una pagina nuova, trascina il pallino per collegarla, e segni sezioni e stato. Si importa da JSON o Markdown e si esporta in JSON, Markdown, Mermaid (draw.io, Excalidraw) e PNG. L'**AI** può aggiungere o cambiare pagine e step. Da telefono la struttura è un elenco da spuntare. I modelli da riusare sono nel pulsante **Modelli dei siti** in basso.
- **Tickets**: richieste di assistenza aperte e chiuse, con note e link esterno.
- **SmartReport**: report generato con l'AI (situazione attuale, problemi critici, prossime azioni).

> Ogni eliminazione (rate, file, link, credenziali, preventivi) chiede conferma.
`,
    },
    {
        id: 'calcolatore', group: 'lavoro', icon: '🧮', title: 'Calcolatore preventivi',
        text: `
### Preventivo veloce
Il pulsante arancione apre una finestra piccola: **cliente** (anche nuovo), **pacchetto**, **prezzo** e **Crea**. Il PDF nasce e finisce nella scheda del cliente.
- Il prezzo è già quello del listino e puoi cambiarlo. Se lo abbassi, scegli tu se scrivere lo sconto nel preventivo.
- **Personalizza** porta tutto nel calcolatore completo, per aggiungere funzioni, lavoro e spese.
- In alto scegli **Un prezzo** o **Tre prezzi**: con tre si apre il calcolatore, che crea le tre offerte.
- Preferisci partire dal calcolatore completo? Togli la spunta **Parti sempre da qui**. Lì trovi **Veloce**, in alto, per tornare a questa finestra.

### Calcolatore completo
A sinistra scegli, a destra vedi sempre **prezzo**, **ore di lavoro** e quanto **ti resta all'ora**.

1. **Pacchetto**: Base, Pro o Premium.
2. **Funzioni**: accanto a ogni voce ci sono prezzo e ore. Quelle meno usate stanno in «Altre funzioni»; se una è bloccata, c'è scritto cosa serve. **Blog**, **Appuntamenti**, **Forum** e **Newsletter** richiedono l'**Area utente**: attivala prima.
3. **Lavoro e spese in più**: ricerca, studio del materiale, marca da bollo. Un clic le aggiunge o le toglie.

### Lavoro e spese in più
- **+ Aggiungi voce** chiede nome, ore, spesa e quando usarla: «La scelgo ogni volta», «Sempre» (già attiva in ogni preventivo nuovo) o «Solo in questo preventivo».
- ✎ modifica o elimina una voce. I preventivi già salvati non cambiano.

### Ore e costi interni
- Le ore si sommano **da sole**: pacchetto, funzioni e voci in più. Con **Correggi** scrivi tu il totale, e puoi tornare al calcolo automatico.
- Le ore di ogni funzione stanno nel **listino**, accanto ai prezzi: cambiano con il listino in uso.
- Le ore per il costo orario dello studio, più le spese, sono i **costi interni**: si aggiungono al prezzo e il cliente non li vede.
- «Ti resta» è il guadagno per ora, tolti costi e tasse. È rosso quando è sotto il tuo minimo.

### Il prezzo
Si legge dall'alto in basso, come uno scontrino: ogni riga è una somma o una sottrazione.
- **Prezzo calcolato**: pacchetto, funzioni e costi interni.
- **Sconto**: in € o in %, con il motivo se vuoi.
- **Arrotonda**: all'euro, ai 5, 10, 50 o 100 €, dopo lo sconto e IVA compresa. La scelta resta per i prossimi preventivi.
- **Prezzo finale**: quello che paga il cliente. Con **Scrivilo tu** decidi la cifra e la differenza compare in **Ritocco tuo**; **Togli** torna al prezzo calcolato. Se poi cambi funzioni o sconto, la tua cifra si adegua.

- I ritocchi il cliente non li vede: finiscono nella voce del pacchetto. Sotto il prezzo finale leggi cosa vede lui. Se il prezzo è così basso che il pacchetto andrebbe sotto zero, la differenza esce come sconto.

### Un preventivo con tre prezzi
Come i popcorn al cinema: la seconda costa poco meno della terza ma ha molto meno, e la terza sembra un affare.

1. In alto scegli **Tre prezzi** (oppure **Crea tre offerte…**, nel riquadro Effetto esca). Un preventivo nuovo parte sempre da **Un prezzo**.
2. Scrivi **il prezzo che vuoi tu** e scegli se è della **prima**, della **seconda** o della **terza**. Tutte e tre si creano da sole, prezzi e funzioni.
3. Premi **Crea le tre offerte**. In alto compaiono tre caselle: ne tocchi una e sotto modifichi tutto, come in un preventivo normale. Cliente, data, IVA e condizioni sono in comune.

- **Solo dal prezzo** crea tutte e tre, compresa quella con il tuo prezzo, e sostituisce quello che hai aperto. **Dal preventivo aperto** tiene le tue funzioni e crea le altre due.
- **Differenza 2ª e 3ª %**: quanto costa meno la seconda. Più è piccola, più spinge verso la terza.
- **Rifai le offerte…** le ricrea, dalla casella aperta o solo da un prezzo. **Un prezzo**, in alto, torna a un preventivo unico con l'offerta aperta.
- La casella con scritto **In modifica** è quella che stai cambiando: pacchetto, funzioni e prezzo sotto sono i suoi.

**Scheda confronto**
- È il documento per il cliente: i tre prezzi affiancati, con le funzioni di ognuno e nessuna frase. C'è in PDF, Word ed Excel.
- Nella scheda del cliente, **Configurazione**, i tre prezzi stanno in un riquadro solo. Lì trovi **Vedi** e **Invia per email**: l'email si prepara da sola con i tre prezzi e la richiesta di rimandarla firmata. La controlli e la mandi tu.
- Quando arriva la scheda firmata, sotto l'email scegli la proposta segnata: il CRM la segna accettata e l'importo la segue.
- Nel **pacchetto completo** (Altro) ci sono la scheda confronto, un PDF per ogni prezzo, il riepilogo per te e il file per riaprire tutto.
- Clicca un prezzo per vederne le voci; **Apri nel calcolatore** apre proprio quello. Se il cliente sceglie a voce, usa **Usa come principale**. Fino ad allora vale la terza.

Nei preventivi normali il riquadro **Effetto esca** è solo un suggerimento per te e non aggiunge niente al documento.

### Il documento per il cliente
Il **PDF** si compila da solo con quello che hai scelto: servizi senza il prezzo di ognuno, un solo prezzo finale, pagamento, tempi e firma. Per cambiarlo premi **Modifica documento**.
- **A sinistra** c'è l'elenco delle sezioni: accendi, spegni e sposta. Clicca una sezione per modificarla: resta ferma in alto e il foglio va subito a quel punto. **Tutte le sezioni** torna all'elenco.
- **A destra** vedi il foglio. Clicca un punto qualsiasi e a sinistra si apre il campo giusto.
- **Aa**, accanto a un testo, ne cambia dimensione, spessore e colore.
- **Si salva da solo** nel preventivo. Se poi cambi prezzo o funzioni, i tuoi testi restano e si aggiorna solo il resto. Se il preventivo è già in una scheda, premi **Aggiorna la scheda**.
- **Prezzo:** lo cambi nella sezione Prezzo, anche i tre della scheda confronto, e si aggiorna anche nel calcolatore. Se lo svuoti torna quello calcolato. Sconto e IVA si cambiano nel calcolatore.
- **Pagamento:** parte da 50% di acconto e 50% alla fine.
- **Pagamento a rate** è una sezione a parte, spenta. Quando la accendi prende il posto di Pagamento: scegli 2, 3 o 4 rate, uguali o con le quote che vuoi.
- **Dalla scheda cliente:** premi **Modifica documento** in Configurazione, o **Modifica** accanto al file in Pagamenti. Alla fine **Salva nella scheda** mette il PDF nuovo al posto di quello di prima.
- **Usa per i prossimi** tiene testi e stile anche per i preventivi nuovi, senza i dati del cliente. **Togli modifiche** torna al documento di partenza.
- **Modello preventivo** (nella barra in basso, o **Modello** in alto nel calcolatore) è dove scrivi i testi una volta sola, per preventivo e scheda confronto: sezioni, descrizioni dei servizi, pagamento, accettazione e aspetto. Si salva da solo; nomi e prezzi che vedi sono di esempio.
- **Sul telefono** il documento si guarda soltanto (**Vedi documento**): si modifica dal computer.
- Le modifiche valgono per il PDF. Word ed Excel restano quelli di sempre.

### Dal preventivo al cliente
1. Prepara il preventivo e compila «Cliente».
2. Premi **Aggiungi al cliente** e scegli il cliente (quello con lo stesso nome è già proposto).
3. Se il cliente ha già altri preventivi, scegli tu: **Sostituisci** uno di quelli (spariscono anche i suoi PDF e Word) o **Aggiungilo come nuovo**. Decidi se il nuovo è il **principale** e se salvare anche la configurazione.
4. Alla fine scegli se allegare il **preventivo PDF** (e Word): finisce tra i preventivi del cliente con stato «In attesa».

### Più preventivi per lo stesso cliente
- **Aggiungi preventivo** (in alto nella scheda, o in Pagamenti) apre il preventivo veloce, o il calcolatore completo, con il cliente già scelto.
- La scheda **Configurazione** li mostra tutti: clicca una casella per vedere voci, totale, ore stimate e redditività.
- Importo, pacchetto e ore del cliente seguono il **principale**. Per cambiarlo: **Usa come principale**.
- Quando un preventivo viene accettato, diventa lui il principale.
- **Eliminare:** se elimini il file in Pagamenti, il preventivo sparisce anche da Configurazione. Con **Elimina** in Configurazione, invece, il PDF resta in Pagamenti.
- **🧮 Apri nel calcolatore** lo riapre. Dopo le modifiche premi **Aggiorna la scheda**: sotto leggi se la scheda ha ancora il prezzo di prima. Il PDF nuovo prende il posto di quello di prima.
- Per tenere tutti e due: **Altro → Aggiungi a un cliente come nuovo…**

### Da sapere
- Chiudere il calcolatore chiede conferma; il lavoro resta aperto finché non ricarichi il CRM.
- **Altro** contiene Word, Excel, **pacchetto completo** e riepilogo interno.
- Un preventivo salvato si riapre con i prezzi, le ore e i costi di quel giorno. Se oggi sono diversi te lo dice, e con «Aggiorna a oggi» usi quelli nuovi.
- Preventivi salvati e pacchetti completi vanno in \`Dati\\Calcolatore\` (o nella cartella scelta nelle Impostazioni) e finiscono in ogni backup.
- Prezzi, ore, costi dello studio, voci in più e guadagno minimo si cambiano in **Impostazioni → Calcolatore** (pulsante «Costi e listino»). Il listino Standard non si modifica: duplicalo.
- Gli export PDF/Word/Excel scaricano le librerie la prima volta: serve internet.
`,
    },
    {
        id: 'roi', group: 'lavoro', icon: '📈', title: 'Calcolatore ROI',
        text: `
Mostra quanto rende ogni lavoro, prospect esclusi. Il valore è il preventivo (o le rate) più gli abbonamenti già maturati; le ore arrivano da «Ore lavorate» o, se è vuoto, dalla stima del calcolatore.
- Imposta quanto vale una tua ora e la percentuale di tasse e contributi. In **Spese** scrivi i costi del progetto (dominio, foto, plugin).
- **0%** vuol dire che hai guadagnato esattamente il valore delle tue ore; sotto zero, meno.
- Senza ore il ROI non si calcola.
`,
    },
    {
        id: 'statistiche', group: 'lavoro', icon: '🪞', title: 'Statistiche',
        text: `
Uno specchio di come lavori, solo per te. Si apre dal pulsante **Statistiche** in basso.

**Come lavoro** usa le ore segnate in «Ore lavorate»:
- **La tua ora vale:** valore dei progetti finiti diviso le ore. Finché non ce ne sono di finiti conta quelli in corso.
- **Ore per progetto:** passa a **€ all'ora** per vedere quali rendono di più; la linea tratteggiata è la tua media. Tocca un progetto per aprire la scheda.
- **Ore al mese** e **per giorno della settimana**.
- **Ore previste e ore vere:** quanto sbagli nei preventivi, sui progetti finiti.
- Un progetto è finito quando il cliente è «Completato» o archiviato come concluso. Tasse, spese e valore minimo dell'ora sono quelli del Calcolatore ROI.

**Da sempre** sono i totali assoluti, anche dei clienti archiviati:
- Incassato e da incassare, clienti, progetto medio, ore, preventivi accettati, abbonamenti, to-do e ticket chiusi.
- **Anno per anno**, i tuoi **record**, chi ti ha pagato di più, in che mesi incassi, pacchetti venduti, da dove arrivano i clienti e perché ne hai persi.
- Gli incassi sono le rate segnate come pagate, divise per scadenza.
`,
    },
    {
        id: 'email', group: 'lavoro', icon: '✉️', title: 'Email ai clienti',
        text: `
Scrivi ai clienti e leggi le loro risposte senza uscire dal CRM. Un'email parte solo se la invii, la programmi o avvii una sequenza.

### Prima volta
Apri il CRM dal suo indirizzo **https** e vai in **Email → Casella**: i passi sono scritti lì, con i link.
1. Crei la tua app su Google, gratis e solo per te, e incolli l'indirizzo che ti dà il CRM.
2. Scarichi il file da Google e lo carichi nel CRM.
3. Attivi la **Gmail API**.
4. Premi **Collega Gmail** e confermi su Google. Ti arriva un'email di prova.

Compila anche **nome** e **firma**. Non c'è niente da rinnovare: va ricollegato, con un clic, solo se cambi la password di Google o togli il permesso. Se avevi collegato Gmail quando il CRM poteva solo inviare, premi **Ricollega Gmail** una volta.

### Posta
Il pulsante **Email** in basso apre la posta: a sinistra i clienti con cui ti scrivi, a destra la conversazione.

- **Nuova email:** premi **+** e scegli il cliente: in cima ci sono quelli a cui non hai ancora scritto. Per un contatto nuovo scrivi il suo indirizzo: crei la sua scheda tra i prospect, oppure con **È di un cliente che ho già** lo aggiungi a una scheda che c'è.
- **Come riconosce i clienti:** dagli indirizzi email nelle schede, anche quelli aggiuntivi. Se in una conversazione degli ultimi 45 giorni risponde qualcuno da un altro indirizzo, la risposta arriva lo stesso nella scheda giusta e puoi aggiungere l'indirizzo con un clic.
- **Il resto della posta:** il CRM cerca solo gli indirizzi dei clienti e le risposte alle loro conversazioni. Le altre email non le apre.
- **Eliminate:** se elimini un'email in Gmail sparisce anche dal CRM; se la ripristini, torna. Se era già partita, chi l'ha ricevuta ce l'ha comunque: per fermarla c'è solo **Annulla invio**, nei primi secondi.
- **In Gmail:** le nuove email dei clienti passano dalla posta in arrivo all'etichetta **CRM**. Non si elimina niente. Si può spegnere in **Email → Casella**.
- **Conversazioni passate:** al primo collegamento il CRM copia quelle dell'ultimo anno, senza spostarle.

### Scrivere a un cliente
1. Nella scheda del cliente premi la busta in alto a destra, oppure il tab **Email**.
2. Premi **Scrivi**, oppure il brief già proposto: è quello del pacchetto della scheda. Gli altri modelli sono in **Altro**.
3. Rileggi e correggi il testo. Se manca un dato, il CRM ti dice quale.
4. Premi **Invia**. Per mandarla più tardi premi l'orologio, scegli il giorno e premi **Programma**. Dopo **Invia** hai 10 secondi per annullare.

- **Barra sotto il testo:** l'orologio programma, la graffetta allega (file dal computer, preventivo, documenti, file della scheda), poi foto, AI, anteprima e modelli. Il cestino elimina la bozza; la **X** in alto chiude e la bozza resta.
- **A chi parte:** l'indirizzo è scritto sopra **Invia**. Se non è nella scheda del cliente diventa rosso.
- **CC:** premi **Cc** e scrivi uno o più indirizzi, separati da una virgola (al massimo 10). Gli indirizzi della scheda e di chi è già nella conversazione li aggiungi con un clic. Nel sollecito restano le stesse persone in CC.
- **Foto:** premi l'icona della foto, incollala o trascinala nel testo. Nel punto scelto compare **[foto 1]**; con l'occhio vedi il risultato.
- **Sollecito:** dopo un'email il CRM ti propone il sollecito a 5 giorni. Se il cliente risponde via email, i solleciti in programma si fermano da soli. Se ti risponde a voce o su WhatsApp premi **Altro → Mi ha risposto a voce o su WhatsApp**.
- **Orari:** valgono quelli del server, e le email partono anche con il CRM chiuso. Se il server era spento e sono passate più di 3 ore, l'email resta ferma e ti chiede conferma.
- **Da controllare:** Gmail non ha confermato l'invio. Guarda in Posta inviata e premi **È partita** o **Non è partita**: il CRM non la rimanda da solo, per non mandarla due volte.

### Scrivere con l'AI
L'icona con le stelline sotto il testo c'è nelle email, nei modelli e nelle sequenze.
1. Scrivi in poche parole cosa vuoi dire e premi **Scrivi**.
2. Rileggi. Con **Più breve**, **Più cordiale**, **Più formale** e **Correggi** la sistemi, oppure scrivi cosa cambiare. **Torna a prima** rimette il testo di prima.

- **Dati del cliente:** l'AI riceve i nomi dei campi, come **[nome]** e **[prezzo]**, e li riempie il CRM. Nome, contatti, importi e firma presenti nella scheda vengono sostituiti dai campi anche nel testo che le mandi.
- **Cosa legge:** le tue indicazioni e il testo che stai scrivendo; nei solleciti e nelle sequenze anche l'inizio della tua email precedente. Le email dei clienti non le riceve mai: se rispondi, scrivi tu cosa dire. Con un servizio cloud questi testi escono dal tuo PC.
- **Se le manca un'informazione** la lascia tra parentesi in arancione, e l'email non parte finché non la completi.
- **Token:** dopo ogni risposta vedi quanti ne ha usati. Il modello si sceglie in **Impostazioni → Intelligenza artificiale → Assistente email**.

### Preventivo in pochi clic
1. Nella conversazione con il cliente premi **Preventivo**.
2. Scegli il pacchetto, con lo sconto se serve, e premi **Crea e prepara l'email**.
3. Rileggi e premi **Invia**.

Prezzi, voci e PDF sono quelli del calcolatore. Il preventivo finisce anche nella scheda del cliente, con importo e pacchetto. Per aggiungere funzioni premi **Personalizza nel calcolatore**: quando hai finito, **Aggiungi al cliente** e poi **Scrivi l'email**.

- **Accettazione:** l'email chiede al cliente di rimandare il preventivo firmato. Quando ti arriva un documento, sotto la sua email premi **Sì, è firmato**: il preventivo risulta accettato e compare **Segna come vinto**. Se scrive solo «Accetto», premi **Chiedi la firma** e la risposta è già pronta.
- **Trattativa:** quando l'email parte, un prospect passa da solo a **Preventivo inviato**. Se era già più avanti non cambia.
- **Nei tuoi modelli** quella richiesta si mette scrivendo **[accetta]**. La frase si cambia in **Modelli → Modifica i valori**.
- **Se c'è già un preventivo** puoi mandare quello, con **Usa questo**, o crearne uno nuovo.
- **Nei modelli e nelle sequenze** la graffetta, con **Il preventivo del cliente**, allega l'ultimo preventivo di ogni cliente, esclusi quelli rifiutati. Se manca, l'email non parte e il CRM ti propone di crearlo.

### Sequenze
Una fila di email già pronte che partono da sole, a distanza di giorni. Le trovi in **Email → Sequenze**: ce ne sono alcune da cui partire, e puoi crearne altre. **Invia preventivo** manda il preventivo e poi due solleciti. Se non la vedi, scegli **Aggiungi un esempio…**.
1. Premi **Modifica** per cambiare testi, foto e giorni tra un'email e l'altra. Si salva da solo.
2. Premi **Avvia** e scegli uno o più clienti. Prima di confermare vedi cosa riceve il cliente e quando.
3. Da lì in poi non devi fare altro.

- **Dalla scheda del cliente:** tab **Email**, poi **Altro** e la sequenza. Per un cliente nuovo la scegli mentre lo crei.
- **Se il cliente risponde** la sequenza si ferma da sola e ti arriva l'avviso. Per ogni sequenza puoi decidere di farla continuare lo stesso.
- **Una sola email diversa:** apri la sequenza in corso nella conversazione e premi **Modifica questa email**.
- **Fermarla:** premi **Ferma**. Le email già partite restano nella conversazione.
- **Se cambi una sequenza,** quelle già avviate vanno avanti com'erano.
- **Se un'email resta ferma** (per esempio perché il server era spento), le successive la aspettano.

### Avvisi
Il numero rosso su **Email** dice quante email devi leggere o controllare; quelle da leggere sono anche nel titolo della pagina e sull'icona dell'app installata.
- **Notifiche:** premi **Avvisami quando arriva un'email** nella posta, una volta per ogni dispositivo. Arrivano anche con il CRM chiuso e aprono la conversazione. Su iPhone aggiungi prima il CRM alla schermata Home.
- **Ogni quanto controllare:** in **Email → Casella**, da ogni minuto a ogni ora.
- Gli avvisi riguardano solo i clienti che hai nel CRM.

### Documenti
In **Email → Documenti** carichi privacy policy, contratti e listini. Li alleghi con la graffetta alle email, ai modelli e alle sequenze.
- **Allega a ogni preventivo:** metti la spunta su Termini, Privacy e gli altri documenti del contratto. Partono da soli insieme al preventivo e alla scheda confronto, anche nelle sequenze. Se una volta non servono, li togli dall'email con la **X**.
- **Carica nuova versione** sostituisce il file: modelli, bozze ed email programmate usano subito quella nuova. Le email già inviate restano com'erano.
- Il nome si cambia nel campo; è quello che vede il cliente.

### Modelli
In **Email → Modelli** scrivi i tuoi testi. I dati tra parentesi quadre, come **[nome]** o **[prossima-rata]**, si riempiono da soli: scrivi **[** e il CRM te li suggerisce. In verde quelli che si riempiono, in arancione quelli che mancano o non esistono. A ogni modello puoi aggiungere foto e allegati.

**Modifica i valori**, sotto il testo, cambia quello che i campi scrivono: nomi e pagine dei pacchetti, la frase di **[accetta]**, i tuoi dati e la firma. I dati del cliente si cambiano nella sua scheda.
`,
    },
    {
        id: 'mappa', group: 'lavoro', icon: '🗺️', title: 'Mappa attività',
        text: `
Le attività di una zona, prese da OpenStreetMap, per capire chi contattare.
1. Spostati con **Vai a…** o trascinando la mappa, poi premi **Cerca qui**. Con **Scegli area** disegni tu il riquadro; cliccando un comune cerchi in tutto il suo territorio.
2. Clicca un'attività e segna se l'hai fatta tu, se ha già un sito o se non ce l'ha. Puoi aggiungere etichette e note.
3. Collegala a un cliente oppure creane un prospect.

- **Sito, Social, Google Maps e Street View** si aprono in una finestra dentro il CRM. Alcuni siti non lo permettono: in quel caso usa **Apri fuori**.
- Una **zona** o un **comune** è conquistato quando tutte le attività sono revisionate e almeno una l'hai revisionata tu.
- **Livelli** mostra o nasconde zone, comuni e aree già cercate. **Tabella** elenca tutto e si esporta in Excel.

> Se una ricerca fallisce, l'area non viene segnata come cercata: i server gratuiti di OpenStreetMap a volte sono pieni. Riprova dopo qualche minuto.
`,
    },
    {
        id: 'lead', group: 'lavoro', icon: '🧲', title: 'Pipeline prospect e archivio',
        text: `
Il pulsante verde acqua apre la **pipeline dei prospect**: i contatti che non sono ancora clienti attivi. Un prospect è un normale cliente con stato *Prospect* (lo stesso del Kanban): non c'è un secondo elenco, quindi niente doppioni.

### Le fasi
Nuovo contatto → Call fatta → Preventivo inviato → Trattativa, poi **Vinto** o **Perso**. Trascina le schede da una colonna all'altra, oppure aprile con un clic per modificarle. «Elenco» mostra gli stessi prospect in tabella. Gli stessi campi si trovano nella scheda cliente, scheda *Generale*, finché lo stato è Prospect.

### Cosa si annota
- **Fonte** (passaparola, sito, social…), **valore stimato** e **probabilità di chiusura**: il *valore pesato* è il valore moltiplicato per la probabilità.
- **Prossima azione** con data: se scade, o se il prospect non si muove da 7 giorni, la scheda si evidenzia.

### Vinto e Perso
- **Vinto**: il cliente passa da Prospect a *In lavorazione*, con la stessa scheda e tutto quello che c'è già dentro.
- **Perso**: viene chiesto il motivo e il cliente va in **Archivio**.

### Archivio 📦
Il pulsante grigio apre i clienti archiviati, divisi in *Persi*, *Lavoro concluso* e *Altro*, con ricerca, motivo e data. Si archivia dalla scheda cliente con «📦 Archivia» (anche un cliente Completato). Un cliente archiviato non compare più in Kanban, elenchi, calendario e attività, ma **non viene cancellato**: «Ripristina» lo riporta com'era (un prospect perso riparte dalla pipeline).
- Gli **incassi** restano nelle statistiche e le **rate non pagate** restano tra quelle scadute.
- Per eliminare un cliente per sempre apri la sua scheda (serve la password master).

### Da sapere
- «⚙️ Fonti e motivi» cambia gli elenchi di fonti e di motivi di perdita (separati da virgola).
- Le statistiche (valore pesato, tasso di chiusura, prospect per fonte, motivi di perdita) sono in **Panoramica business**.
- Le automazioni hanno gli eventi *Lead creato / cambio fase / vinto / perso*.
`,
    },
    {
        id: 'ore', group: 'lavoro', icon: '⏱️', title: 'Ore lavorate',
        text: `
Serve a sapere **quanto guadagni all'ora** con un cliente. Ogni volta che lavori per lui segni quanto; il CRM divide il valore del progetto per le ore.

1. Apri la scheda del cliente e premi ⏱️.
2. Premi **Avvia il timer** e lavora: continua anche se chiudi il CRM. Con **Ferma e segna** le ore si aggiungono da sole, arrotondate ai 5 minuti in su. Lo fermi anche dalla pastiglia in basso.
3. Oppure tocca quanto hai lavorato (30 min, 1 ora…) o scrivilo: \`1,5\`, \`1:30\` o \`45 min\`.
4. Se vuoi, scegli il giorno e scrivi cosa hai fatto. Premi **Aggiungi**: è già salvato.

- **Valore del progetto:** è l'importo del preventivo in Pagamenti o, se manca, la somma delle rate.
- **Ore previste:** se hai collegato un preventivo del calcolatore, la barra mostra quante ne hai usate e quante ne restano. Diventa gialla dall'80% e rossa quando le superi.
- **Timer:** ne va uno alla volta. Se ne avvii un altro, quello di prima si ferma e le sue ore vengono segnate. **Annulla** lo ferma senza segnare niente.
- **Correggere:** tocca una riga per cambiarla o eliminarla.
- **Grafico, PDF ed Excel** sono in fondo, anche per un periodo solo.
- Le stesse ore servono al Calcolatore ROI e alle Statistiche.
`,
    },
    {
        id: 'automazioni', group: 'lavoro', icon: '⚡', title: 'Automazioni',
        text: `
Le automazioni fanno cose da sole quando succede qualcosa. Si costruiscono a blocchi collegati: un **evento** di partenza, eventuali **condizioni** (IF / ELSE), **attese** e **azioni** sul CRM.

### Eventi disponibili
- Clienti: creato, modificato, eliminato, cambio di stato, tag aggiunto o tolto.
- Lead: creato, cambio di fase, vinto, perso.
- Note e attività: nota creata su un cliente, todo creato o completato.
- Pagamenti: pagamento registrato.
- Pianificazioni: ogni giorno, settimana o mese a un'ora precisa, in una data, oppure a intervalli fissi.
- Sistema: avvio dell'app e accesso.

Ogni automazione si attiva o disattiva con l'interruttore e ha il suo registro delle esecuzioni. Tra le azioni ci sono i clienti (stato, tag), i todo (anche ricorrenti), le note, **Esegui backup** ed **Esporta dati**. Se un backup non riesce, il registro dice perché.

### Cose da sapere
- Le automazioni **a tempo** (a un'ora, in una data o a intervalli) girano **sul server**: partono anche con il CRM chiuso, una volta sola. Se il server si riavvia, un orario saltato viene recuperato entro un'ora.
- Con il CRM aperto le loro modifiche compaiono da sole entro qualche secondo.
- Per le automazioni a tempo «Solo login» non vale: partono sempre. «Esporta dati» salva una copia nella cartella dei backup.
- I backup fatti dal server non contengono le preferenze del browser (per esempio l'aspetto scelto): quelli creati con **Crea Backup Ora** sì.
- Le automazioni legate a un **evento** (cliente creato, todo completato…) partono dalla finestra in cui l'evento succede.
- Le attese possono durare al massimo 5 minuti.
`,
    },
    {
        id: 'monitor', group: 'lavoro', icon: '🟢', title: 'Monitoraggio siti',
        text: `
Il pulsante verde mostra lo stato dei siti seguiti con **UptimeRobot**: online/offline/in pausa, uptime e barretta delle ultime 24 ore, scadenza SSL e dominio, ultimo incidente e storico (24 ore, 7 o 30 giorni).
- Serve la **API key read-only** di UptimeRobot, inserita la prima volta.
- Ogni monitor si collega a un cliente (anche in automatico in base al dominio): lo stato compare nella scheda del cliente.
- Le richieste sono limitate per restare nel piano gratuito, quindi i dati si aggiornano ogni tanto e non in tempo reale.
`,
    },
    {
        id: 'ia-intro', group: 'ia', icon: '🤖', title: 'Come funziona l\'IA nel CRM',
        text: `
Le funzioni AI sono cinque e per ognuna scegli quale IA usare in **Impostazioni → Intelligenza artificiale → Quale IA per cosa**:
- **Strumenti dell'editor**: Riscrivi, Migliora, Espandi, Traduci, Idee, Correggi grammatica sul testo selezionato (pulsante **AI** o **Ctrl+Maiusc+A**).
- **Riassunto della nota**: pulsante **AI** senza testo selezionato, poi «Riassumi» (agisce su tutta la nota).
- **Assistente email**: il pulsante **AI** mentre scrivi un'email, un modello o una sequenza.
- **Chat Upersite AI**: il pulsante ✨ in basso a destra. Riceve i dati del CRM scelti in «Dati inviati alla chat».
- **SmartReport**: analisi del singolo cliente (scheda SmartReport). Il servizio si può cambiare anche per il singolo report.

### Il pannello laterale
Strumenti dell'editor e riassunto si aprono in un **pannello a destra** che non blocca la pagina: mentre l'IA lavora puoi continuare a scrivere nella nota o fare altro.
- **–** riduce il pannello a una pillola in basso a destra, che dice se la richiesta è in corso, pronta o fallita; un clic la riapre.
- **✕** chiude il pannello e annulla la richiesta. Anche **Esc** lo chiude, ma solo se non stai scrivendo nella nota.
- Se nel frattempo hai modificato il testo selezionato, il pannello te lo segnala prima di sostituirlo; se l'hai cancellato, puoi comunque inserire il risultato sotto o copiarlo.

### Locale o cloud
- **Locale** (LM Studio, Unsloth Studio): il modello gira sul tuo computer (o su un altro PC di casa). I testi **non escono** dalla rete, nessun costo, ma serve un PC con abbastanza memoria.
- **Cloud** (Ollama Cloud, Google Gemini): il testo viene inviato al servizio. Più potenti e senza carico sul PC, ma con limiti o costi e i dati escono dal PC.

Esempio tipico: un modello locale per gli strumenti dell'editor e il riassunto, Ollama Cloud per la chat.

### Come passano le richieste
L'app non parla mai direttamente con i servizi: chiede al **server del CRM**, che inoltra la richiesta con la chiave giusta. Per questo le chiavi non sono mai nel browser e non serve configurare niente (CORS) in LM Studio.

> Se un servizio è spento o non risponde compare un messaggio chiaro con **Riprova**: il CRM non passa mai da solo a un altro servizio.
`,
    },
    {
        id: 'ia-chiavi', group: 'ia', icon: '🔑', title: 'Servizi, indirizzi e chiavi',
        text: `
Tutto in **Impostazioni → Intelligenza artificiale → Servizi e chiavi**.

### Indirizzi dei servizi locali
Per LM Studio e Unsloth Studio c'è l'indirizzo del server (già compilato con quello standard) e il pulsante **Prova connessione**, che dice quanti modelli trova o perché non si collega.
- Se il servizio gira su un **altro PC di casa** (o su un server come Umbrel), scrivi il suo indirizzo, es. \`http://192.168.1.20:1234\`.
- Sono ammessi solo indirizzi di questo PC o della rete locale: il CRM non contatta indirizzi su internet per i servizi locali.

### Chiavi
Le chiavi servono per Ollama Cloud, Google Gemini e Unsloth Studio (LM Studio solo se hai attivato l'autenticazione del server).
1. Copia la chiave dal sito del servizio (vedi il capitolo del servizio).
2. Incollala nel campo e premi **Salva**.
3. Lo stato diventa «✓ presente». Per sostituirla incolla quella nuova; **Cancella** la elimina.

> La chiave la conserva il server del CRM nel file \`.env.local\` della cartella del programma. Non finisce in \`crm_data.json\`, nei backup o nel browser, e l'app non te la rimostra mai: vedi solo se c'è. Vale subito, senza riavviare il CRM.
`,
    },
    {
        id: 'ia-lmstudio', group: 'ia', icon: '🖥️', title: 'LM Studio (locale)',
        text: `
LM Studio (lmstudio.ai) scarica ed esegue modelli sul tuo PC.

### Prima configurazione
1. Installa LM Studio e scarica un modello dalla ricerca (es. un Qwen o Gemma della dimensione adatta alla tua RAM/VRAM).
2. Apri la scheda **Developer** e avvia il server (**Start Server**). L'indirizzo standard è \`http://127.0.0.1:1234\`.
3. Nel CRM: **Servizi e chiavi** → LM Studio → **Prova connessione**.
4. In **Quale IA per cosa** scegli «LM Studio» e il modello per le funzioni che vuoi.

### Caricare, scaricare e contesto
Con **LM Studio 0.4 o successivo** dal CRM puoi vedere i modelli caricati, caricarli e scaricarli e scegliere il contesto (vedi «Modelli locali e contesto»). Con versioni precedenti funziona tutto il resto, ma il caricamento si gestisce da LM Studio.

### Chiave (facoltativa)
Serve solo se in LM Studio hai attivato l'autenticazione del server: in quel caso inserisci il token in **Servizi e chiavi** (\`LMSTUDIO_API_KEY\`).

> Se il CRM dice «LM Studio non raggiungibile», il server non è avviato oppure l'indirizzo o la porta sono diversi.
`,
    },
    {
        id: 'ia-unsloth', group: 'ia', icon: '🦥', title: 'Unsloth Studio (locale)',
        text: `
Unsloth Studio esegue modelli sul tuo PC e li espone con un'API compatibile con OpenAI.

### Prima configurazione
1. Avvia Unsloth Studio e **carica un modello**.
2. In **Settings → API** crea una chiave (inizia con \`sk-unsloth-\`): viene mostrata una sola volta, copiala subito.
3. Nel CRM: **Servizi e chiavi** → incolla la chiave in Unsloth Studio e premi **Salva**.
4. Controlla l'indirizzo: se il CRM gira **sullo stesso computer** di Unsloth è \`http://127.0.0.1:8888\`. Se il CRM gira **su Umbrel**, in Unsloth apri **Settings → API → Remote & LAN**, premi **Start** su **LAN access** e copia nel CRM l'indirizzo che compare (es. \`http://192.168.1.20:8888\`). Poi **Prova connessione**.
5. In **Quale IA per cosa** scegli «Unsloth Studio» e il modello.

> Unsloth Studio non permette di caricare o scaricare i modelli dall'esterno: si gestiscono dalla sua app, e lì si sceglie anche il contesto.
`,
    },
    {
        id: 'ia-ollamacloud', group: 'ia', icon: '☁️', title: 'Ollama Cloud',
        text: `
Ollama Cloud esegue modelli grandi sui server di Ollama, senza carico sul tuo PC.

### Prima configurazione
1. Accedi su ollama.com e crea una chiave in **Settings → Keys** (ollama.com/settings/keys).
2. Nel CRM: **Servizi e chiavi** → Ollama Cloud → incolla la chiave e premi **Salva**.
3. In **Quale IA per cosa** scegli «Ollama Cloud» per una funzione: l'elenco dei modelli si carica da solo e viene proposto il primo; cambialo dalla tendina accanto (es. \`gpt-oss:120b\`). Se l'elenco non compare premi ⟳.

- I nomi dei modelli si usano **senza** il suffisso \`-cloud\` (quello serve solo nell'app di Ollama).
- Limiti e consumo dipendono dal tuo piano: li vedi su ollama.com/settings/usage. Nel CRM trovi i token usati in «Consumo e costi».

### Costo
Ollama Cloud si paga con un **abbonamento mensile** (il piano), non a token: scrivi l'importo in **Consumo e costi → Prezzi e abbonamenti → Abbonamento mensile**. Se preferisci ragionare a token puoi anche dare al modello un prezzo per milione di token, sotto la funzione in «Quale IA per cosa» o nella stessa pagina dei prezzi.

> È un servizio cloud: con la chat, i dati del CRM scelti in «Dati inviati alla chat» vengono inviati a Ollama.
`,
    },
    {
        id: 'ia-gemini', group: 'ia', icon: '✨', title: 'Google Gemini',
        text: `
Gemini è il servizio di Google, con un piano gratuito che ha un limite di richieste al giorno.

### Prima configurazione
1. Crea una chiave su aistudio.google.com/apikey.
2. Nel CRM: **Servizi e chiavi** → Google Gemini → incolla la chiave e premi **Salva**.
3. In **Quale IA per cosa** scegli «Google Gemini» e il modello.

### Modelli e limiti gratuiti
- **Gemma 4 31B**: circa 1.500 richieste al giorno.
- **Gemini 3.1 Flash Lite**: circa 500 al giorno.
- **Gemini 2.5 Flash**: circa 20 al giorno, il più capace.

La barra «richieste oggi» nella chat compare solo con Gemini e si azzera a mezzanotte UTC. Se finisce la quota, la chat lo dice e suggerisce un altro modello.
`,
    },
    {
        id: 'ia-modelli', group: 'ia', icon: '🧠', title: 'Modelli locali e contesto',
        text: `
In **Impostazioni → Intelligenza artificiale → Modelli locali** vedi tutti i modelli installati in LM Studio, con lo stato **Caricato** o **Non caricato** (per Unsloth Studio i modelli si gestiscono dalla sua app).

### LM Studio su un altro PC
Se il CRM è su Umbrel e LM Studio sul tuo computer, l'indirizzo 127.0.0.1 non funziona: indica Umbrel.
1. In LM Studio: **Developer → Server Settings → Serve on Local Network**.
2. Qui scrivi l'indirizzo del computer, per esempio http://192.168.1.20:1234, e premi **Controlla**.
3. Il computer deve essere acceso e sulla stessa rete. L'opzione CORS non serve.

### Contesto
Il contesto è quanto testo (in token) il modello tiene a mente in una richiesta: istruzioni, dati inviati e conversazione.
- Più contesto = risposte che possono considerare più dati, ma più **memoria** del PC occupata e caricamento più lento.
- Per ogni modello scrivi il numero o scegli un valore (4k, 8k, 16k, 32k… fino al massimo del modello). Vale per tutte le funzioni che usano quel modello.
- Se un modello è già caricato con un contesto diverso compare **Ricarica con questo contesto**.

### Caricare e scaricare
- **Carica** mette il modello in memoria con il contesto scelto; **Scarica** lo toglie e libera memoria.
- **Un solo modello alla volta** (attivo di base): caricando un modello, gli altri dello stesso servizio vengono scaricati. Vale anche quando è una funzione a usare un modello diverso da quello caricato.

> Non serve caricare a mano: quando una funzione usa un modello non caricato, il CRM lo carica da solo (con il contesto scelto). La prima risposta può quindi richiedere più tempo.
`,
    },
    {
        id: 'ia-token', group: 'ia', icon: '📊', title: 'Token, costi e dati inviati',
        text: `
### Consumo e costi
In **Intelligenza artificiale → Consumo e costi** vedi, per periodo (oggi, 7 o 30 giorni, mese, tutto):
- richieste e token in **entrata** (testo inviato) e in **uscita** (risposta), per modello e per funzione;
- il **costo stimato**: in fondo alla pagina, in **Prezzi e abbonamenti**, scrivi per ogni modello cloud il prezzo in euro per milione di token (lo trovi sul sito del servizio) oppure l'abbonamento mensile del servizio. I modelli cloud scelti compaiono lì anche prima di averli usati, e il prezzo si può mettere anche sotto ogni funzione in «Quale IA per cosa». I modelli locali sono gratis.

I numeri sono quelli restituiti dai servizi dopo ogni risposta; se un servizio non li dà vengono stimati dal testo e la pagina lo segnala. **Azzera storico** cancella i conteggi (i prezzi restano).

### Dati inviati alla chat
In **Dati inviati alla chat** scegli cosa la chat riceve a ogni domanda:
- **Completo**: tutto il CRM.
- **Essenziale**: solo ciò che è aperto (rate da pagare, task da fare, ticket aperti, eventi futuri).
- **Minimo**: come Essenziale, senza note e link e senza clienti completati.

Oppure scegli voce per voce (clienti, rate, task, ticket, note, link, eventi). La pagina mostra quanti token occupano i dati scelti, quanti ne risparmi rispetto a «Completo» e quanti ne usa davvero in media la chat.

> Meno dati = risposte più veloci e meno costi, ma la chat non sa nulla di ciò che hai escluso. Con un modello locale, tieni i dati sotto il contesto scelto per quel modello: se lo superano la pagina avvisa.
`,
    },
    {
        id: 'backup', group: 'dati', icon: '💾', title: 'Backup: cosa salva e quando',
        text: `
Imposta la **cartella dei backup** in Impostazioni → Backup Dati (es. \`D:\\Upersite CRM BACKUPS\\Backup\\Salvataggi\`). Lì dentro il CRM crea **una cartella per giorno** (\`gg-mm-aa\`) e, dentro, **una cartella per ogni backup** (\`hh-mm-ss\`): più backup nello stesso giorno non si mescolano. Non scrive nient'altro.

### Cosa c'è nella cartella di un backup
- \`backup_ore_HH-MM-SS.json\`: **tutti i dati** del CRM in quel momento (clienti con note, todo, rate, ticket, accessi cifrati, file e loghi, impostazioni, listino e costi del calcolatore, eventi, automazioni, cronologia AI, profilo) più le **preferenze del browser**. Uno solo per cartella.
- \`Preventivi\\\`: tutti i preventivi dei clienti.
- \`Calcolatore\\\`: configurazioni salvate, pacchetti completi e backup delle impostazioni del calcolatore.
- Qualunque altra cartella che il CRM tiene in \`Dati\\\`.

### Quando si fa
- Con **💾 Crea Backup Ora** nelle Impostazioni.
- Con **⋯ → Termina sessione di lavoro**.
- Da un'automazione con l'azione di backup.
- Prima di ogni **ripristino** (backup «prima del ripristino»).

> Più backup nello stesso giorno: i file .json restano tutti (uno per orario); le cartelle Preventivi e Calcolatore vengono aggiornate e non perdono mai file.

### Esporta / Importa JSON
«Esporta Backup (JSON)» scarica solo il file dati (senza le cartelle Preventivi e Calcolatore): utile per una copia veloce. Per spostare o ripristinare **tutto** usa la cartella dei backup e il ripristino.
`,
    },
    {
        id: 'ripristino', group: 'dati', icon: '♻️', title: 'Ripristinare un backup',
        text: `
Impostazioni → Backup Dati → **♻️ Ripristina da un backup…**

**Hai la cartella sul computer (anche Mac), non zippata?** Premi **📂 Da una cartella del computer…** e scegli la cartella con il file dati (\`crm_data.json\` o \`backup_ore_….json\`) e le cartelle **Preventivi** e **Calcolatore** (o **Dati**, che le contiene). Il CRM le carica e le tratta come un backup: da lì i passaggi sono gli stessi. Se nella cartella ci sono più backup ti chiede quale usare.

1. A sinistra scegli il **giorno** e l'**orario** del backup (oppure la cartella caricata dal computer).
2. A destra controlli cosa contiene: clienti, preventivi, file del calcolatore, automazioni.
3. Scegli **Ripristina tutto** oppure **Solo alcuni clienti**.
4. Scrivi la **password master** e premi Ripristina.
5. Premi **Ricarica il CRM**.

### Ripristina tutto
Puoi scegliere le parti con gli interruttori:
- **Dati del CRM**: sostituiscono quelli attuali (clienti, impostazioni, eventi, automazioni, preferenze). La cartella dei backup resta quella attuale. Le email in programma, anche delle sequenze, restano ferme finché non le confermi.
- **Preventivi** e **Calcolatore**: i file del backup tornano al loro posto.

### Solo alcuni clienti
Spunta i clienti da recuperare (es. uno cancellato per sbaglio, o le note di ieri). Solo loro tornano com'erano nel backup, insieme ai loro preventivi; tutti gli altri restano come sono.

### Sicurezza
- **Prima di ripristinare il CRM salva sempre lo stato attuale** in un backup «prima del ripristino» nella cartella di oggi. Se hai sbagliato backup, ripristina quello e torni indietro.
- Il ripristino **non cancella mai file**: rimette quelli del backup (aggiornando quelli con lo stesso nome).
- Se il backup ha una password master diversa da quella attuale te lo dice: dopo il ripristino completo si accede con la password di allora.

### Su un altro PC (o dopo una formattazione)
1. Installa il CRM e crea una password qualsiasi.
2. In Impostazioni imposta come cartella dei backup quella che contiene le cartelle con data (es. il disco esterno).
3. Ripristina tutto dal backup più recente e accedi con la tua password di sempre.
`,
    },
    {
        id: 'impostazioni', group: 'aiuto', icon: '⚙️', title: 'Impostazioni',
        text: `
Le Impostazioni (menu **⋯ → Impostazioni**) sono divise in schede, elencate a sinistra; il CRM riapre l'ultima scheda usata.
- **Generale**: questo manuale, minuti di inattività prima del blocco, numero di rate predefinito, cursore personalizzato, versione del CRM.
- **Sicurezza**: cambio della password master (le credenziali dei clienti vengono ricifrate da sole) e accesso con Touch ID / Face ID.
- **Backup e dati**: cartella dei backup, backup immediato, ripristino, export/import JSON, cancellazione totale (con password).
- **Calcolatore**: dove salva (cartella dati del CRM o una a scelta), import delle configurazioni del vecchio calcolatore, listini prezzi (una scheda per listino con quello in uso evidenziato; **Modifica** sulla scheda o **Gestisci listini** aprono il gestore con vista in JSON (in sola lettura finché non premi **Modifica**), prezzi e ore con **Salva**, **Confronta** e **Nomi delle voci**; **Standard** non si modifica; nuovo, duplica, rinomina, elimina, import ed export in JSON). Qui ci sono anche «Lavoro e spese in più», i costi dello studio (strumenti e abbonamenti, divisi per la media mensile delle ore dei fogli ore negli ultimi 12 mesi finiti; il mese in corso non conta) e il guadagno minimo. Ogni preventivo salvato si riapre con i suoi prezzi, ore e costi, e nel calcolatore puoi aggiornarlo a oggi.
- **Intelligenza artificiale**: Quale IA per cosa, Servizi e chiavi, Modelli locali, Dati inviati alla chat, Consumo e costi. Tutto spiegato nella sezione «Intelligenza artificiale» di questo manuale.
`,
    },
    {
        id: 'dati', group: 'dati', icon: '📁', title: 'Dove sono i dati',
        text: `
Nella cartella del programma (\`Upersite CRM - software\`):
- \`crm_data.json\`: tutti i dati del CRM.
- \`Dati\\Preventivi\\<cliente>\\\`: i preventivi PDF/Word.
- \`Dati\\Calcolatore\\\`: configurazioni (\`Configurazioni\`) e pacchetti completi (\`Pacchetti\`) del calcolatore.

Questi file restano solo sul tuo PC e non vanno mai su GitHub. La copia di sicurezza è nella cartella dei backup, una cartella per giorno.
`,
    },
    {
        id: 'problemi', group: 'aiuto', icon: '🛟', title: 'Problemi comuni',
        text: `
- **«I dati sono stati modificati da un'altra finestra»**: il CRM è aperto in due schede o finestre. Chiudine una e ricarica: le modifiche dell'altra non sono state salvate.
- **«Imposta una cartella dei salvataggi valida»**: la cartella dei backup non esiste o il disco esterno non è collegato. Collegalo o cambia cartella nelle Impostazioni.
- **Export PDF/Word del calcolatore non parte**: serve la connessione internet la prima volta che lo usi in una sessione.
- **La pagina non si apre**: il server del CRM non è acceso. Controlla che il container sia in funzione (\`docker compose ps\`) e guarda i messaggi con \`docker compose logs\`. Se dice che la chiave di cifratura manca o è errata, controlla il file della chiave.
- **Ho cancellato qualcosa per sbaglio**: Impostazioni → Ripristina da un backup → Solo alcuni clienti.
`,
    },
];

// Gruppi del menu del manuale, nell'ordine in cui compaiono
const GROUPS = [
    { id: 'inizio', label: 'Per iniziare' },
    { id: 'lavoro', label: 'Clienti e lavoro' },
    { id: 'ia', label: 'Intelligenza artificiale' },
    { id: 'dati', label: 'Dati e backup' },
    { id: 'aiuto', label: 'Impostazioni e aiuto' }
];

// Capitoli in ordine di lettura (gruppo per gruppo): serve per «precedente / successivo»
const ORDERED = GROUPS.flatMap(g => SECTIONS.filter(s => s.group === g.id));

const CHAPTER_STORAGE_KEY = 'upersite_manual_chapter';

function readStoredChapter() {
    try {
        const saved = localStorage.getItem(CHAPTER_STORAGE_KEY);
        return ORDERED.some(s => s.id === saved) ? saved : ORDERED[0].id;
    } catch {
        return ORDERED[0].id;
    }
}

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Testo semplice con le parole cercate evidenziate
function highlight(text, query, keyBase) {
    if (!query) return text;
    const parts = text.split(new RegExp(`(${escapeRegExp(query)})`, 'gi'));
    return parts.map((p, i) => (
        p.toLowerCase() === query.toLowerCase() ? <mark key={keyBase + 'm' + i}>{p}</mark> : <React.Fragment key={keyBase + 'm' + i}>{p}</React.Fragment>
    ));
}

// Sintassi minima → elementi React (niente HTML dal testo)
function inline(text, keyBase, query) {
    const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean);
    return parts.map((p, i) => {
        if (p.startsWith('**')) return <strong key={keyBase + i}>{highlight(p.slice(2, -2), query, keyBase + i)}</strong>;
        if (p.startsWith('`')) return <code key={keyBase + i}>{p.slice(1, -1)}</code>;
        return <React.Fragment key={keyBase + i}>{highlight(p, query, keyBase + i)}</React.Fragment>;
    });
}

function renderText(text, query) {
    const lines = text.trim().split('\n');
    const out = [];
    let list = null;
    // Chiavi uniche per tipo di elemento: con chiavi uguali React riuserebbe elementi di un altro capitolo
    const flush = () => { if (list) { out.push(list.ordered ? <ol key={'l' + list.start}>{list.items}</ol> : <ul key={'l' + list.start}>{list.items}</ul>); list = null; } };
    lines.forEach((raw, i) => {
        const line = raw.trim();
        if (!line) { flush(); return; }
        const bullet = /^- (.*)/.exec(line);
        const num = /^\d+\. (.*)/.exec(line);
        if (bullet || num) {
            const ordered = !!num;
            if (!list || list.ordered !== ordered) { flush(); list = { ordered, items: [], start: i }; }
            list.items.push(<li key={i}>{inline((bullet || num)[1], i + '-', query)}</li>);
            return;
        }
        flush();
        if (line.startsWith('### ')) out.push(<h4 key={'h' + i}>{highlight(line.slice(4), query, i + 'h')}</h4>);
        else if (line.startsWith('> ')) out.push(<div key={'t' + i} className="mn-tip">💡 {inline(line.slice(2), i + '-', query)}</div>);
        else out.push(<p key={'p' + i}>{inline(line, i + '-', query)}</p>);
    });
    flush();
    return out;
}

// Quante volte la ricerca compare in un capitolo
function countHits(section, q) {
    if (!q) return 0;
    const hay = (section.title + ' ' + section.text).toLowerCase();
    let count = 0;
    let index = hay.indexOf(q);
    while (index !== -1) { count++; index = hay.indexOf(q, index + q.length); }
    return count;
}

export default function ManualModal({ onClose }) {
    const [query, setQuery] = useState('');
    const [active, setActive] = useState(readStoredChapter);
    const contentRef = useRef(null);

    const q = query.trim().toLowerCase();
    const visible = useMemo(() => (q ? ORDERED.filter(s => countHits(s, q) > 0) : ORDERED), [q]);
    const current = visible.find(s => s.id === active) || visible[0] || null;
    const position = current ? visible.indexOf(current) : -1;
    const prev = position > 0 ? visible[position - 1] : null;
    const next = position >= 0 && position < visible.length - 1 ? visible[position + 1] : null;

    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    // Ogni capitolo si apre dall'inizio
    useEffect(() => {
        if (contentRef.current) contentRef.current.scrollTop = 0;
    }, [current?.id]);

    const goTo = (id) => {
        setActive(id);
        try {
            localStorage.setItem(CHAPTER_STORAGE_KEY, id);
        } catch {
            // localStorage non disponibile: si riparte dal primo capitolo
        }
    };

    const groupLabel = (id) => GROUPS.find(g => g.id === id)?.label || '';

    return (
        <div className="modal-overlay" style={{ zIndex: 2100 }} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
            <style>{MN_CSS}</style>
            <div className="mn-dialog animate-scale-in" role="dialog" aria-modal="true" aria-label="Manuale d'uso">
                <div className="mn-head">
                    <span className="mn-head-icon">📖</span>
                    <div style={{ flex: 1 }}>
                        <h3>Manuale d'uso</h3>
                        <p>Upersite CRM {formatVersionDisplay(APP_VERSION)}</p>
                    </div>
                    <div className="mn-search">
                        <span aria-hidden="true">🔍</span>
                        <input placeholder="Cerca nel manuale…" value={query} onChange={e => setQuery(e.target.value)} autoFocus aria-label="Cerca nel manuale" />
                        {query && <button className="mn-search-clear" onClick={() => setQuery('')} aria-label="Cancella la ricerca">✕</button>}
                    </div>
                    <button className="mn-close" onClick={onClose} title="Chiudi" aria-label="Chiudi">✕</button>
                </div>
                <div className="mn-body">
                    <nav className="mn-toc" aria-label="Capitoli">
                        {q && <div className="mn-results">{visible.length === 0 ? 'Nessun risultato' : `${visible.length} ${visible.length === 1 ? 'capitolo' : 'capitoli'} con «${query.trim()}»`}</div>}
                        {GROUPS.map(g => {
                            const items = visible.filter(s => s.group === g.id);
                            if (items.length === 0) return null;
                            return (
                                <div key={g.id} className="mn-group">
                                    <div className="mn-group-label">{g.label}</div>
                                    {items.map(s => (
                                        <button key={s.id} className={current?.id === s.id ? 'on' : ''} onClick={() => goTo(s.id)} aria-current={current?.id === s.id ? 'page' : undefined}>
                                            <span>{s.icon}</span>
                                            <span className="mn-toc-title">{s.title}</span>
                                            {q && <em className="mn-hits">{countHits(s, q)}</em>}
                                        </button>
                                    ))}
                                </div>
                            );
                        })}
                    </nav>

                    <div className="mn-content" ref={contentRef}>
                        {/* Su schermo stretto il menu diventa una tendina */}
                        {visible.length > 0 && (
                            <select className="input mn-mobile-select" value={current?.id || ''} onChange={e => goTo(e.target.value)} aria-label="Capitolo">
                                {GROUPS.map(g => {
                                    const items = visible.filter(s => s.group === g.id);
                                    return items.length === 0 ? null : (
                                        <optgroup key={g.id} label={g.label}>
                                            {items.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
                                        </optgroup>
                                    );
                                })}
                            </select>
                        )}

                        {!current && <div className="mn-empty">Nessun capitolo contiene «{query.trim()}».</div>}
                        {current && (
                            <section key={current.id}>
                                <div className="mn-crumb">{groupLabel(current.group)}</div>
                                <h3><span>{current.icon}</span>{highlight(current.title, q, 't')}</h3>
                                {renderText(current.text, q)}
                                <div className="mn-pager">
                                    {prev ? (
                                        <button onClick={() => goTo(prev.id)}><small>← Precedente</small>{prev.title}</button>
                                    ) : <span />}
                                    {next ? (
                                        <button className="mn-next" onClick={() => goTo(next.id)}><small>Successivo →</small>{next.title}</button>
                                    ) : <span />}
                                </div>
                            </section>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}

const MN_CSS = `
.mn-dialog { background: var(--bg-card, #fff); border-radius: 24px; box-shadow: 0 30px 90px rgba(20,20,60,0.28); width: min(1100px, 100%); height: min(860px, calc(100vh - 48px)); display: flex; flex-direction: column; overflow: hidden; }
.mn-head { display: flex; align-items: center; gap: 14px; padding: 18px 24px; border-bottom: 1px solid var(--border-light); flex-wrap: wrap; }
.mn-head h3 { margin: 0; font-size: 1.2rem; font-weight: 800; }
.mn-head p { margin: 2px 0 0; font-size: 0.8rem; color: var(--text-tertiary); }
.mn-head-icon { width: 44px; height: 44px; border-radius: 14px; display: flex; align-items: center; justify-content: center; font-size: 1.3rem; background: var(--primary-ghost); }
.mn-search { display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 12px; border-radius: 12px; background: var(--bg-input); border: 1.5px solid transparent; min-width: 240px; }
.mn-search:focus-within { border-color: var(--primary); background: var(--bg-card, #fff); }
.mn-search span { opacity: 0.55; }
.mn-search input { border: none; outline: none; background: transparent; font: inherit; font-size: 0.9rem; flex: 1; color: var(--text-primary); }
.mn-search-clear { border: none; background: none; cursor: pointer; color: var(--text-tertiary); padding: 2px 4px; }
.mn-close { width: 36px; height: 36px; border-radius: 50%; border: none; cursor: pointer; background: var(--bg-input); color: var(--text-secondary); }
.mn-close:hover { background: #FFE0E0; color: #C24E36; }
.mn-body { display: grid; grid-template-columns: 270px 1fr; flex: 1; min-height: 0; }
.mn-toc { border-right: 1px solid var(--border-light); padding: 12px; overflow-y: auto; display: flex; flex-direction: column; gap: 2px; background: var(--bg-hover); }
.mn-results { font-size: 0.75rem; color: var(--text-tertiary); padding: 4px 12px 8px; }
.mn-group { display: flex; flex-direction: column; gap: 2px; margin-bottom: 10px; }
.mn-group-label { font-size: 0.68rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px; color: var(--text-tertiary); padding: 6px 12px 4px; }
.mn-toc button { display: flex; gap: 10px; align-items: center; text-align: left; border: none; background: none; padding: 8px 12px; border-radius: 12px; cursor: pointer; font: inherit; font-size: 0.85rem; color: var(--text-secondary); }
.mn-toc button:hover { background: var(--bg-card, #fff); }
.mn-toc button.on { background: var(--bg-card, #fff); color: var(--primary); font-weight: 700; box-shadow: var(--shadow-sm); }
.mn-toc-title { flex: 1; }
.mn-hits { font-style: normal; font-size: 0.7rem; background: var(--primary-ghost); color: var(--primary); border-radius: 999px; padding: 1px 7px; }
.mn-content { overflow-y: auto; padding: 22px 40px 40px; font-size: 0.92rem; line-height: 1.65; color: var(--text-secondary); }
.mn-mobile-select { display: none; width: 100%; margin-bottom: 14px; }
.mn-crumb { font-size: 0.72rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px; color: var(--primary); margin-bottom: 4px; }
.mn-content h3 { display: flex; gap: 10px; align-items: center; font-size: 1.35rem; color: var(--text-primary); margin: 0 0 14px; }
.mn-content h4 { font-size: 0.98rem; color: var(--text-primary); margin: 20px 0 6px; }
.mn-content p { margin: 0 0 8px; }
.mn-content ul, .mn-content ol { margin: 0 0 10px; padding-left: 22px; }
.mn-content li { margin-bottom: 4px; }
.mn-content strong { color: var(--text-primary); }
.mn-content code { background: var(--bg-input); padding: 1px 6px; border-radius: 6px; font-size: 0.84em; color: var(--text-primary); word-break: break-all; }
.mn-content mark { background: rgba(227, 169, 60, 0.55); color: inherit; border-radius: 3px; padding: 0 1px; }
.mn-tip { background: var(--primary-ghost); border-radius: 12px; padding: 10px 14px; margin: 12px 0; color: var(--text-primary); font-size: 0.88rem; }
.mn-pager { display: flex; justify-content: space-between; gap: 12px; margin-top: 32px; padding-top: 18px; border-top: 1px solid var(--border-light); }
.mn-pager button { display: flex; flex-direction: column; gap: 2px; max-width: 48%; border: 1px solid var(--border-light); background: var(--bg-card, #fff); border-radius: 12px; padding: 10px 14px; cursor: pointer; font: inherit; font-size: 0.86rem; font-weight: 600; color: var(--text-primary); text-align: left; }
.mn-pager button:hover { border-color: var(--primary); color: var(--primary); }
.mn-pager button small { font-size: 0.7rem; font-weight: 500; color: var(--text-tertiary); }
.mn-pager .mn-next { text-align: right; align-items: flex-end; margin-left: auto; }
.mn-empty { padding: 40px; text-align: center; color: var(--text-tertiary); }
@media (max-width: 760px) {
    .mn-body { grid-template-columns: 1fr; }
    .mn-toc { display: none; }
    .mn-mobile-select { display: block; }
    .mn-content { padding: 14px 18px 30px; }
    .mn-search { min-width: 0; flex: 1 1 100%; order: 3; }
}
`;
