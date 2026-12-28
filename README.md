<p align="center">
  <img src="Upersite%20CRM%20-%20software/src/assets/logo.svg" width="96" alt="Upersite CRM">
</p>

<h1 align="center">Upersite CRM</h1>

<p align="center">
  Il CRM di Upersite Studio: clienti, preventivi, pagamenti, prospect sulla mappa, task, note e automazioni.<br>
  Si installa con Docker sul tuo server e si usa dal browser. I dati restano tuoi, cifrati sul tuo disco.
</p>

**Versione:** 2.30.1-stable · [Cronologia](Versioning.txt) · [Guida all'uso](Upersite%20CRM%20-%20software/Guida_UpersiteCRM.md)

<p align="center">
  <img src="docs/screenshots/dashboard.png" alt="Pipeline dei clienti in vista Kanban, con statistiche e rate scadute" width="900">
</p>

## Come si presenta

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/cliente-pagamenti.png" alt="Scheda cliente, sezione Pagamenti con rate e preventivi"><br><sub><b>Scheda cliente</b>: pagamenti, rate, preventivi, task, note e accessi.</sub></td>
    <td width="50%"><img src="docs/screenshots/panoramica.png" alt="Panoramica del business con grafico a radar e situazione finanziaria"><br><sub><b>Panoramica del business</b>: incassi, crediti aperti e stato dei clienti.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/mappa.png" alt="Mappa attività con le attività della zona, gli stati e le zone da conquistare"><br><sub><b>Mappa attività</b>: chi ha già un sito, chi no e chi è già cliente.</sub></td>
    <td width="50%"><img src="docs/screenshots/roi.png" alt="Calcolatore ROI con guadagno, media all'ora e resa di ogni lavoro"><br><sub><b>Calcolatore ROI</b>: quanto ti rende ogni lavoro.</sub></td>
  </tr>
  <tr>
    <td width="50%" align="center"><img src="docs/screenshots/mobile.png" alt="Il CRM su telefono, con la barra di navigazione in basso" width="260"><br><sub><b>Da telefono</b>: stessa app, con la navigazione in basso.</sub></td>
    <td width="50%" align="center"><img src="docs/screenshots/login.png" alt="Schermata di accesso con password master"><br><sub><b>Accesso</b>: password master verificata dal server.</sub></td>
  </tr>
</table>

<sub>Le immagini mostrano dati inventati.</sub>

## Cosa fa

- **Clienti** in vista Kanban (Prospect → In lavorazione → Completato → Sospeso), lista e tabella, con tag, logo e ricerca
- **Pipeline prospect** con fasi, valore pesato e prossime azioni, più l'archivio dei clienti
- **Posta con i clienti** a tutto schermo, dal tuo Gmail (accesso con Google): una conversazione per cliente, risposte, foto e allegati, modelli con i dati della scheda (suggeriti mentre scrivi), brief per pacchetto, invio programmato con l'ora del server e solleciti che si fermano se il cliente risponde. In Gmail le email dei clienti finiscono sotto l'etichetta "CRM"
- **Preventivo in pochi clic**: scegli il pacchetto, il PDF nasce dal calcolatore e l'email è pronta con l'allegato; si può mettere anche in modelli e sequenze, che non partono se manca; il cliente lo accetta con un pulsante e la trattativa si aggiorna da sola
- **Assistente AI per le email** (facoltativo): scrive, risponde e corregge usando i campi tra parentesi quadre al posto dei dati della scheda, senza ricevere le email dei clienti, con poche centinaia di token a richiesta
- **Sequenze di email**: più email già pronte che partono da sole a distanza di giorni, su uno o più clienti, e si fermano se il cliente risponde
- **Avvisi di posta**: il server controlla ogni quanto vuoi tu e manda una notifica con il numero di email da leggere, solo per i clienti nel CRM
- **Mappa attività**: le attività di una zona o di un intero comune (da OpenStreetMap) con stato, etichette, tabella, export Excel e collegamento ai clienti; zone e comuni da conquistare. Sito, Google Maps e Street View si aprono dentro il CRM
- **Finanza**: preventivi (con sconto a importo o percentuale), rate e scadenze, **abbonamenti ricorrenti** che creano da soli le rate, transazioni recenti, dashboard con grafici e panoramica del business
- **Notifiche push** giornaliere delle scadenze (attività e rate), anche con il CRM chiuso
- **Server MCP** di sola lettura, per consultare il CRM da un assistente AI
- **Vista telefono** semplice e in sola lettura (Oggi, Clienti, Incassi, scheda cliente con chiama / WhatsApp / email), con il passaggio alla versione completa; si può installare come app dalla schermata Home
- **Task** con priorità, scadenze e ricorrenza, matrice di Eisenhower e calendario
- **Note** con editor ricco e grafo in stile Obsidian
- **Ticket** per cliente e **ore lavorate**, anche con il timer, con quanto guadagni all'ora
- **Logo** di ogni cliente; foto e documenti si aprono sopra al CRM
- **Credenziali** dei clienti cifrate con la password master
- Accesso anche con **Touch ID o Face ID**, dal CRM aperto in https
- **Preventivo veloce**: cliente, pacchetto e prezzo in una schermata, e il PDF finisce nella scheda
- **Calcolatore preventivi** integrato: pacchetto, funzioni, lavoro e spese in più, con prezzo, ore e guadagno all'ora sempre in vista; dal prezzo calcolato al prezzo finale come in uno scontrino, con sconto e arrotondamento, tre prezzi con effetto esca creati da un solo prezzo, con scheda confronto da mandare per email, e più preventivi per cliente; documento PDF di design con testi, blocchi e stile modificabili dal pannello accanto all'anteprima; export Word ed Excel
- **Calcolatore ROI**: quanto ti rende ogni lavoro, da importi, ore lavorate e spese
- **Statistiche** personali: ore, progetti, quanto vale in media la tua ora, ore previste e vere; e i totali di sempre, con incassi, clienti, anni e record
- **Monitoraggio siti** con UptimeRobot e **cassetta degli attrezzi** con link e guide
- **Automazioni**: editor a nodi per workflow (eventi, condizioni, azioni); quelle a orario girano sul server, anche con il CRM chiuso
- **AI** (facoltativa): chat, report sui clienti, riassunti delle note, email. Servizi locali (LM Studio, Unsloth Studio) o cloud (Ollama Cloud, Google Gemini)
- **Backup** con percorso reale verificato e ripristino, anche di soli alcuni clienti o da una cartella del tuo computer (non serve zipparla)

## Installazione con Docker

Serve solo Docker. Funziona su amd64 e arm64 (PC, Mac, Raspberry Pi, Umbrel).

```bash
git clone https://github.com/tombino104/Upersite-CRM.git
cd "Upersite-CRM/Upersite CRM - software"
```

**1. Crea la chiave di cifratura** (una volta sola) e conservala anche nel password manager: senza di lei i dati non si recuperano.

```bash
mkdir secrets
openssl rand -base64 32 > secrets/crm_encryption_key.txt
```

**2. Avvia**

```bash
docker compose up -d --build
```

**3. Apri** <http://localhost:3000> e crea la password master.

Nelle Impostazioni → Backup scrivi come cartella dei salvataggi `/backups`: è la cartella `backups/` accanto al `docker-compose.yml`.

### Cartelle e volumi

| Nel container | Sul computer | Contiene |
|---|---|---|
| `/data` | `./data` | `crm_data.json`, email (`crm_mail.json`, `crm_inbox.json`) con foto e allegati, preventivi, calcolatore, chiavi AI |
| `/backups` | `./backups` | backup con data |

Dati, backup e chiavi non finiscono mai nell'immagine né su git.

### Impostazioni (variabili d'ambiente)

| Variabile | Default | A cosa serve |
|---|---|---|
| `CRM_ENCRYPTION_KEY` / `CRM_ENCRYPTION_KEY_FILE` | – | Chiave di cifratura (direttamente o da file, es. secret di Docker). Senza chiave i file restano in chiaro e il server lo scrive nel log |
| `CRM_DATA_DIR` | `/data` | Cartella dei dati |
| `PORT` / `HOST` | `3000` / `0.0.0.0` | Porta e indirizzo del server |
| `CRM_SESSION_HOURS` | `12` | Ore di inattività dopo cui la sessione scade |
| `CRM_TRUST_PROXY` | `0` | Mettilo a `1` dietro Tailscale o Cloudflare Tunnel, così il blocco dopo i tentativi sbagliati vale per chi prova davvero |
| `AI_ENV_FILE` | `<dati>/.env.local` | File con le chiavi dei servizi AI |
| `CRM_BACKUP_DIR` | `/backups` | Cartella dei backup usata finché non se ne sceglie un'altra nelle Impostazioni |
| `CRM_BROWSE_ROOTS` | `/backups:/cartelle:/data` | Cartelle che «Sfoglia…» può mostrare (separate da `:`). In `/cartelle` monti le cartelle in più; in `/data` puoi creare una cartella tua accanto ai dati |
| `CRM_PATH_HINTS` | _(vuoto)_ | Spiega dove si trovano le cartelle sul server, es. `/data=Apps/mia-app/data/data;/backups=Apps/mia-app/data/backups`: l'app lo mostra accanto ai percorsi |

### Aggiornare

```bash
git pull
docker compose up -d --build
```

I dati stanno nei volumi, quindi non si perdono. Se il server non parte dopo un aggiornamento, guarda `docker compose logs`.

### Accesso da fuori casa

Per sicurezza la porta è aperta solo su `127.0.0.1`. Per usare il CRM da altri dispositivi metti davanti **Tailscale Serve** o un **Cloudflare Tunnel** (HTTPS) e imposta `CRM_TRUST_PROXY=1`. Non aprire la porta direttamente su internet.

### Umbrel

L'immagine è pubblicata su GitHub Container Registry per amd64 e arm64:

```
ghcr.io/tombino104/upersite-crm:<versione>
```

Nel `docker-compose.yml` di un'app Umbrel mappa `/data` e `/backups` su cartelle dell'app e passa `CRM_ENCRYPTION_KEY`.

I backup vanno da soli in `/backups`. Per salvarli in una cartella di Umbrel (Home, disco esterno o di rete), su umbrelOS 2.0 aggiungi al manifest dell'app una cartella in `folderAccess` montata in `/cartelle`:

```yaml
folderAccess:
  - id: backup-folder
    name: Cartella dei backup
    note: Scegli una cartella; nel CRM la trovi in /cartelle con «Sfoglia…» (Impostazioni → Backup e dati).
    mounts:
      - service: web
        targetPath: /cartelle
```

Poi nelle impostazioni dell'app su Umbrel scegli la cartella, e nel CRM la selezioni con **Sfoglia…**.

## Sicurezza

- **Login sul server:** ogni richiesta alle API richiede una sessione (cookie `HttpOnly`, `SameSite=Strict`, `Secure` in HTTPS). Dopo 5 password sbagliate il server blocca i tentativi, con attese sempre più lunghe.
- **Touch ID / Face ID (passkey):** si attivano dalle Impostazioni confermando con la password. Il dispositivo tiene la chiave privata; sul server c'è solo quella pubblica (`crm_passkeys.json`, cifrato). Cambiare o reimpostare la password le annulla tutte.
- **Cifratura a riposo:** `crm_data.json`, `crm_mail.json`, `crm_inbox.json`, le copie nei backup, i preventivi e gli allegati delle email sono cifrati con AES-256-GCM. La chiave la dai tu e non sta nel codice né nei dati. Se la chiave manca o è sbagliata il server non parte, senza rovinare i dati.
- **Credenziali dei clienti:** cifrate anche con la password master (AES-GCM, chiave da PBKDF2), quindi restano illeggibili anche a chi ha la chiave del server.
- **Segreti:** le chiavi dei servizi AI restano sul server (`.env.local`), il browser parla solo con `/api/ai/*`. Il file `.env.local` e il calcolatore non sono cifrati.
- **Notifiche push:** il server cifra il messaggio (RFC 8291) e lo manda solo ai servizi push noti (Google, Apple, Mozilla, Microsoft), senza seguire reindirizzamenti. Chiavi e dispositivi iscritti stanno in `crm_push.json` (cifrato come i dati). Servono https (o localhost); su iPhone e iPad il CRM va aggiunto alla schermata Home.
- **Email:** Gmail si collega con OAuth, tramite un'app Google creata da te in [modalità Personal](https://support.google.com/cloud/answer/15544987). Il CRM chiede il permesso di leggere, inviare e spostare la posta (`gmail.modify`), non di eliminarla per sempre. Cerca solo gli indirizzi nelle schede dei clienti e le risposte nelle loro conversazioni: le altre non le apre. Il permesso resta sul server, non torna mai al browser e non entra nei backup; "Scollega" lo toglie anche da Google. Per collegarlo serve un indirizzo https con un dominio (o `localhost`).
- **Server MCP (sola lettura):** spento di default; si accende dalle Impostazioni → Sicurezza con la password master. Non esiste nessuno strumento che scrive o cancella. Le chiavi (`ucrm_…`) hanno un nome e una scadenza (30 giorni di default, massimo 365), si revocano subito e sul server resta solo l'impronta SHA-256 (`crm_mcp.json`). Escono solo campi scelti uno per uno: mai Accessi (credenziali), file, chiavi AI o password. Le richieste dal browser sono rifiutate (controllo Origin), c'è un limite di 60 richieste al minuto per chiave e un blocco dopo troppi tentativi sbagliati; ogni uso finisce nel registro e nel log. Indirizzo: `https://<il tuo indirizzo>/mcp`. Su Umbrel il percorso `/mcp` è dietro l'accesso di Umbrel, salvo che lo escludi nella configurazione del proxy.
- **Mappa attività:** ricerche e pezzi di mappa passano dal server, quindi OpenStreetMap non vede il tuo dispositivo. Prima di aprire un sito nella finestra interna il server controlla che lo permetta, e rifiuta gli indirizzi della rete locale.
- Le note e le risposte dell'AI vengono ripulite con DOMPurify. Le richieste che modificano i dati richiedono un header interno e rifiutano le richieste cross-site.

**Non sono cifrati:** i backup creati prima di attivare la cifratura (restano in chiaro dove sono), le configurazioni del calcolatore e `.env.local`.

### Password master dimenticata

Dal computer dove gira il server:

```bash
docker exec upersite-crm node server/reset-password.js
```

Poi apri subito il CRM e creane una nuova. I dati dei clienti restano; le password della sezione Accessi sono cifrate con la vecchia password master e tornano leggibili solo reimpostando la stessa di prima. Il file precedente viene copiato accanto all'originale.

## Sviluppo

Servono [Node.js](https://nodejs.org) 20.19 o superiore e `npm install`.

```bash
cd "Upersite CRM - software"
npm install
npm run dev          # sviluppo, su http://localhost:5173
npm run build        # compila l'app in dist/
npm start            # server di produzione (serve dist/ e le API) su http://localhost:3000
npm run reset-password
```

Con `npm run dev` e `npm start` i dati stanno nella cartella del programma (`crm_data.json`, `crm_mail.json`, `crm_inbox.json`, `Dati/`, `.env.local`), a meno di impostare `CRM_DATA_DIR`. Sono tutti esclusi da git.

```
Upersite CRM - software/
├── src/                  # app React (App.jsx, components/, hooks/, utils/)
├── server/
│   ├── index.js          # server di produzione: serve dist/ e le API
│   ├── api.js            # le API (dati, backup, preventivi, calcolatore, AI)
│   ├── auth.js           # login e sessioni
│   ├── passkeys.js       # Touch ID e Face ID
│   ├── scheduler.js      # automazioni a orario e abbonamenti
│   ├── mail.js           # email: bozze, programmazione, storico
│   ├── mailSequences.js  # sequenze di email
│   ├── gmail.js          # collegamento a Gmail (OAuth)
│   ├── mailMessage.js    # testo completo dell'email (MIME)
│   ├── mailInbox.js      # posta ricevuta: ricerca, conversazioni, etichetta in Gmail
│   ├── mailParse.js      # lettura delle email ricevute
│   ├── push.js           # notifiche push
│   ├── mapProxy.js       # mappa: OpenStreetMap, comuni, controllo dei siti
│   ├── mcp.js            # server MCP in sola lettura
│   ├── vault.js          # cifratura a riposo
│   ├── aiProxy.js        # ponte verso i servizi AI
│   └── reset-password.js
├── public/               # logo, calcolatore preventivi
├── Dockerfile
└── docker-compose.yml
```

Stack: React 19, Vite 7, Node.js (solo moduli integrati nel server), Recharts, React Flow, Leaflet, jsPDF.

## Versioni e rilasci

Formato `Major.Minor.Patch-stato` (`alpha`, `beta`, `stable`). Quando cambi versione aggiorna lo stesso numero in:

- `Upersite CRM - software/package.json` e `package-lock.json` (due volte, in cima)
- `Upersite CRM - software/src/utils/version.js`
- questo `README.md` e i commenti di `.github/workflows/docker-image.yml`
- `Versioning.txt`, con una riga su cosa è cambiato

Per pubblicare l'immagine Docker:

```bash
git tag v2.30.1-stable
git push origin v2.30.1-stable
```

Il workflow `.github/workflows/docker-image.yml` costruisce l'immagine per amd64 e arm64 e la pubblica su `ghcr.io/tombino104/upersite-crm` con i tag `v2.30.1-stable`, `2.30.1-stable` e `latest`. Dopo la prima pubblicazione controlla su GitHub (Packages) che il pacchetto sia pubblico.
