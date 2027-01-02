# Upersite CRM — Guida all'Uso

> Il manuale aggiornato e completo è dentro il CRM: **⋯ → Impostazioni → Generale → 📖 Manuale d'uso** (con ricerca). Questa pagina è un riassunto, utile soprattutto quando il CRM non parte.

Upersite CRM gira sul tuo server (con Docker) e si usa dal browser per gestire clienti, pagamenti, preventivi e progetti: i dati restano tuoi, cifrati sul tuo disco.

---

## 🚀 1. Come avviare il CRM

Il CRM è un server: lo accendi una volta e lo apri dal browser, da qualsiasi dispositivo che lo raggiunga. L'installazione completa è nel `README.md` del progetto.

### Con Docker (consigliato)
Dalla cartella del programma:
```bash
docker compose up -d --build   # avvia (o aggiorna) il CRM
docker compose logs -f         # guarda cosa sta facendo
docker compose down            # lo spegne (i dati restano)
```
Poi apri <http://localhost:3000> (o l'indirizzo Tailscale / Cloudflare del tuo server).

### Senza Docker (sviluppo)
```bash
npm install                  # solo la prima volta
npm run dev                  # sviluppo: http://localhost:5173
npm run build && npm start   # come in produzione: http://localhost:3000
```

### Se il CRM non si apre
- **Il container si ferma subito:** `docker compose logs`. Se dice che manca la chiave o che è errata, controlla il file `secrets/crm_encryption_key.txt`: dev'essere la stessa chiave con cui i dati sono stati cifrati.
- **«I dati sono stati modificati da un'altra finestra»**: il CRM è aperto in due schede o finestre. Chiudine una e ricarica.
- **Ritorno alla schermata di login:** la sessione è scaduta (di base dopo 12 ore senza usarlo) o il server è stato riavviato. Rientra con la password.
- **«Troppi tentativi»:** dopo 5 password sbagliate il server fa aspettare qualche secondo, poi sempre di più.

---

## 🔐 2. Accesso e password master

Al primo avvio crei il **nome utente** e la **password master**. È l'unica chiave del CRM e cifra anche le password della sezione **Accessi** dei clienti. Non è salvata in chiaro da nessuna parte.

- Dopo un periodo di inattività il CRM si blocca e chiede di nuovo la password. Di base sono 5 minuti; si cambia in Impostazioni → Generale.
- **⋯ → Blocca CRM** lo blocca subito (pausa pranzo).
- **⋯ → Termina sessione di lavoro** fa un backup completo e poi blocca: usalo a fine giornata.

**Touch ID e Face ID.** Apri il CRM dal suo indirizzo https, vai in **Impostazioni → Sicurezza**, scrivi la password e premi **Attiva Touch ID / Face ID su questo dispositivo** (una volta per ogni dispositivo). Da quel momento nella schermata di accesso, anche dopo il blocco, compare **Accedi con Touch ID / Face ID**.

- La password funziona sempre, e serve ancora per la sezione Accessi, le eliminazioni, il ripristino e le altre conferme.
- Dalla stessa pagina puoi rimuovere un dispositivo. Cambiando o reimpostando la password vengono rimossi tutti.
- Con un indirizzo http il pulsante non compare: il browser lo permette solo in https (o sul computer stesso, `localhost`).

> **Password dimenticata:** dal computer dove gira il server esegui `docker exec upersite-crm node server/reset-password.js` (senza Docker: `npm run reset-password`) e riapri il CRM: ne crei una nuova e clienti e loghi restano. Le password della sezione Accessi però tornano leggibili solo se reimposti la stessa password di prima. Il file dati è cifrato: non si modifica a mano.

---

## 👥 3. Schermata principale

- **Kanban / Lista** (in alto a destra): due modi di vedere i clienti. Nella Kanban trascini un cliente tra **Prospect → In lavorazione → Sospeso → Completato**; la barra sulla scheda mostra a colpo d'occhio a che punto sono i pagamenti.
- **«X clienti ▾»** accanto al nome: elenco rapido dei clienti, più profilo utente e calendario.
- **🔍 Ricerca** (premi **Spazio** per andarci): cerca per nome, azienda, email, pacchetto e **tag** (anche scrivendo `#tag`).
- **🔔 Notifiche**: todo in scadenza o scaduti, rate scadute o in scadenza nei prossimi 3 giorni.
- **Pulsanti tondi in basso:** ⚡ Automazioni, 🟩 Monitoraggio siti, 📊 Panoramica business, 🧮 Calcolatore preventivi, 📝 Modello preventivo (i testi di preventivo e scheda confronto, scritti una volta sola), 📈 Calcolatore ROI, 🪞 Statistiche, 🧲 Pipeline prospect, ✉️ Email, 🗺️ Mappa attività, 📦 Archivio clienti, 🔧 Cassetta degli attrezzi; ✨ in basso a destra l'Assistente AI.

---

## ⚙️ 4. La scheda cliente

Clic su un cliente per aprire la scheda. I campi si salvano con **Salva** (se chiudi senza salvare te lo chiede); logo, preventivi, ore lavorate e configurazione del calcolatore si salvano subito. Foto e documenti si aprono sopra al CRM.

1. **Logo:** clic sul riquadro colorato, o trascinaci un'immagine, per mettere il logo o una foto. Si vede anche nelle liste e nella posta.
2. **Finanza:** totale del preventivo e rate con le scadenze. Prima di eliminare una rata, un file, un link o una credenziale il CRM chiede conferma.
3. **Configurazione:** tutti i preventivi fatti con il calcolatore, uno per casella (voci, sconto, IVA, totale, ore stimate, redditività). Importo e pacchetto del cliente seguono quello **principale**. Con **+ Aggiungi preventivo** (anche in alto nella scheda e in Pagamenti) o **🧮 Apri nel calcolatore** ne aggiungi altri: quelli di prima restano. Un preventivo con tre prezzi compare in un riquadro solo, con la sua **scheda confronto** da vedere o mandare per email. Eliminando il file in Finanza, il preventivo sparisce anche da qui.
4. **File:** archivia documenti del cliente (es. carta d'identità); vedi quanto spazio occupano.
5. **Note:** appunti in Markdown con anteprima dal vivo (titoli, grassetto, elenchi, checklist, tabelle, immagini), elenchi numerati a tre livelli con Tab (2.1, 2.2.1), anteprima dei link passandoci sopra o toccandoli, collegamenti tra note con `[[`, data e ora di salvataggio.
6. **Più email:** "+ Aggiungi email" sotto il campo Email; tutti gli indirizzi sono cercabili.
7. **Stato dei preventivi:** per ogni preventivo scegli *In attesa*, *Accettato* o *Rifiutato*.
8. **Ore lavorate (⏱️):** premi **Avvia il timer** e quando lo fermi le ore si aggiungono da sole (arrotondate ai 5 minuti in su), oppure le scrivi tu; il CRM divide il valore del progetto per le ore e ti dice **quanto guadagni all'ora**. Se c'è un preventivo del calcolatore mostra anche le ore previste e quelle che restano. Grafico, PDF ed Excel sono in fondo.
9. **Email:** la posta con quel cliente e la sequenza in corso, dentro la sua scheda. Con **Preventivo** scegli il pacchetto e l'email è pronta con il PDF allegato. Quando il cliente lo rimanda firmato, il CRM ti avvisa e lo segni accettato con un clic.
10. **Sito:** a che punto è il sito del cliente. **Checklist** ha step e sottostep con la percentuale: uno step collegato a un modello di email si segna da solo quando quell'email parte, quello che non riguarda il cliente lo segni «Non serve», e da «Altro» incolli una lista da Obsidian o aggiungi gli step nuovi del modello senza perdere le spunte. **Struttura** è la mappa delle pagine, con sezioni e stato: si importa da JSON o Markdown e si esporta in JSON, Markdown, Mermaid (per draw.io ed Excalidraw) e PNG. Da telefono la struttura è un elenco da spuntare.

> **Modelli dei siti:** il pulsante in basso tiene la checklist modello e le strutture da riusare. **Assegna a un cliente** ne mette una copia nella sua scheda: le modifiche al modello non toccano i clienti che l'hanno già.

> **Calcolatore preventivi (🧮):** si apre il **preventivo veloce**: cliente, pacchetto, prezzo e il PDF è nella scheda. Con **Personalizza** passi al calcolatore completo. Lì scegli pacchetto, funzioni e «Lavoro e spese in più» (ricerca, studio, marca da bollo); le ore si sommano da sole. Il prezzo si legge come uno scontrino: **prezzo calcolato**, **sconto** (€ o %), **arrotondamento** e **prezzo finale**, che puoi anche scrivere tu con «Scrivilo tu». Con **Tre offerte** scrivi un prezzo, dici se è della prima, della seconda o della terza, e il calcolatore le crea tutte e tre con l'effetto esca: poi modifichi ogni voce e il documento è uno solo, la **scheda confronto**. Con **Aggiungi al cliente** scegli il cliente: il preventivo si aggiunge alla scheda Configurazione oppure, se vuoi, **sostituisce** uno di quelli che ci sono già, con i suoi PDF e Word (se è uno già presente, il pulsante diventa **Aggiorna la scheda**), scegli se è il principale e puoi allegare il PDF/Word tra i preventivi del cliente. Listini (prezzi e ore), voci in più, costi dello studio e guadagno minimo si gestiscono in Impostazioni → Calcolatore: con **Gestisci listini** crei, duplichi, confronti e modifichi i listini (anche come JSON) e cambi i **nomi** di pacchetti e servizi. Le spese dello studio si dividono per la media mensile delle ore dei fogli ore (ultimi 12 mesi finiti). Ogni preventivo salvato mantiene i prezzi, le ore e i costi usati.

> **Calcolatore ROI (📈):** mostra quanto ti rende ogni lavoro, dagli importi, dalle ore lavorate e dalle spese.

> **Statistiche (🪞):** uno specchio di come lavori, solo per te: ore totali, progetti, quanto vale in media la tua ora, ore per progetto, per mese e per giorno, ore previste e vere. In **Da sempre** ci sono i totali assoluti: incassi, clienti, anno per anno, record, chi ha pagato di più, pacchetti venduti e provenienza dei clienti.

> **Email (✉️):** il pulsante in basso apre la posta con i clienti a tutto schermo: leggi le risposte e rispondi da lì. Con **+** scrivi a un cliente con cui non hai ancora conversazioni o a un indirizzo nuovo, che diventa una scheda o si aggiunge a una che hai già. Accanto a **Invia** leggi sempre a chi parte. In **Documenti** tieni privacy policy, contratti e listini da allegare: quando ne carichi una nuova versione, modelli ed email programmate usano quella. Le email si riconoscono dagli indirizzi nelle schede; in Gmail quelle nuove passano sotto l'etichetta **CRM** e le altre il CRM non le apre. Nella scheda del cliente, tab **Email**, prepari il brief del suo pacchetto dal modello, lo rileggi e lo invii o lo programmi. In email e modelli puoi mettere foto e allegati; nelle email anche più persone in **CC**. I dati tra parentesi quadre (`[nome]`, `[prossima-rata]`…) si riempiono dalla scheda: scrivi `[` e te li suggerisce. Con il pulsante **AI** l'email te la scrive o corregge l'assistente, che usa gli stessi campi al posto dei dati del cliente. I solleciti si fermano da soli quando il cliente risponde. In **Sequenze** prepari più email che partono da sole a distanza di giorni: le avvii su uno o più clienti e si fermano se rispondono. Quando un cliente ti scrive ricevi una notifica con il numero di email da leggere: la accendi dalla posta, una volta per dispositivo, e in **Casella** scegli ogni quanto controllare. Le email passano dal tuo Gmail, collegato con l'accesso di Google. Casella e modelli si impostano dal pulsante Email in basso; gli orari sono quelli del server e le email partono anche con il CRM chiuso.

> **Mappa attività (🗺️):** sposta la mappa e premi **Cerca qui** (o **Scegli area**) per trovare le attività della zona da OpenStreetMap. Per ognuna segni se l'hai fatta tu, se ha già un sito o se non ce l'ha, e la colleghi a un cliente o la trasformi in prospect. Cliccando un comune puoi cercare in tutto il suo territorio. Se una ricerca fallisce l'area non viene segnata come cercata: riprova dopo qualche minuto.

> **Cassetta degli attrezzi (🔧):** link ai tool online (🧰 Attrezzi) e a guide e risorse (📚 Documenti), con categorie, note e ⭐ per tenerli in alto. Finiscono in ogni backup.

> **Automazioni (⚡):** quelle a tempo (a un'ora, in una data o a intervalli) girano **sul server**: partono anche con il CRM chiuso, una volta sola, secondo il fuso orario del server (`TZ`, predefinito Europe/Rome). Se il server si riavvia, un orario saltato viene recuperato entro un'ora. Quelle legate a un evento partono dalla finestra in cui l'evento succede. Le attese durano al massimo 5 minuti. L'esito di ogni esecuzione, anche di un backup, è nel registro dell'automazione.

> **Clienti completati:** quando un cliente passa a "Completato", i suoi todo spariscono dall'elenco e dalla matrice di Eisenhower.

---

## 💾 5. Backup e ripristino

Imposta la **cartella dei backup** in Impostazioni → Backup e dati (es. un disco esterno). Il CRM ci crea **una cartella per giorno** (`gg-mm-aa`) e dentro **una cartella per ogni backup** (`hh-mm-ss`), con il file dati di quell'ora, i Preventivi, il Calcolatore e le altre cartelle di `Dati`. Più backup nello stesso giorno non si mescolano: ognuno ha il suo file e le sue copie.

**Quando si fa un backup:** con **💾 Crea Backup Ora** nelle Impostazioni, con **⋯ → Termina sessione di lavoro**, da un workflow, e sempre prima di un ripristino.

**Per tornare indietro:** Impostazioni → Backup e dati → **♻️ Ripristina da un backup…**, scegli giorno e ora, poi **Ripristina tutto** oppure **Solo alcuni clienti**, scrivi la password master e ricarica. Prima del ripristino il CRM salva lo stato attuale, quindi puoi sempre annullare.

**Da una cartella del tuo computer (anche Mac, non zippata):** nella stessa finestra premi **📂 Da una cartella del computer…** e scegli la cartella con il file `.json` e le cartelle Preventivi e Calcolatore (o Dati). Il CRM la carica e la tratta come un backup.

**Dove sono i file:** in Impostazioni → Backup e dati il riquadro «Dove si trovano i tuoi file» mostra i percorsi reali letti dal server e se la cartella dei backup funziona. Dopo «Crea Backup Ora» il messaggio riporta il percorso completo del backup, controllato sul disco.

**Su un altro PC (o dopo una formattazione):** installa il CRM (`npm install`), crea una password qualsiasi, imposta come cartella dei backup quella con le cartelle per giorno e fai **Ripristina tutto** dal backup più recente. Poi accedi con la tua password di sempre.

> «Esporta Backup (JSON)» scarica solo il file dati, senza preventivi e calcolatore: va bene per una copia veloce, non per spostare tutto.

---

## 📁 6. Dove sono i dati

Con Docker stanno nelle cartelle `data` e `backups` accanto al `docker-compose.yml`; senza Docker, nella cartella del programma.

| Cosa | A cosa serve |
|---|---|
| `crm_data.json` | **Tutti i dati del CRM**, cifrati. Non cancellarlo e non modificarlo |
| `Dati/Preventivi/`, `Dati/Calcolatore/` | Preventivi PDF/Word dei clienti (cifrati) e file del calcolatore |
| `.env.local` | Le chiavi dei servizi AI (Gemini, Ollama Cloud, Unsloth). Si gestiscono da Impostazioni → Intelligenza artificiale |
| `secrets/crm_encryption_key.txt` | **La chiave di cifratura.** Senza non si riaprono i dati: tienine una copia nel password manager |
| `backups/` | I backup con data (nelle Impostazioni la cartella è `/backups`) |

Tutto questo resta sul tuo server e non va mai su GitHub. La copia di sicurezza è nella cartella dei backup.
