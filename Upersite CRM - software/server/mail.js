// Email ai clienti: casella, bozze, email programmate e storico. Vive tutto sul server, in crm_mail.json
// (cifrato come i dati): il browser non scrive mai questo file, quindi una finestra rimasta indietro
// non può rimettere in coda un'email già partita.
//
// Stati di un'email:
//   draft      bozza da rivedere
//   scheduled  partirà a `sendAt` (data e ora scritte nel file: riavvii e browser chiuso non contano)
//   sending    in partenza adesso
//   sent       consegnata a Gmail
//   held       ferma: serve una conferma (in ritardo, cliente archiviato, email precedente non partita…)
//   failed     Gmail l'ha rifiutata
//   uncertain  non si sa se è partita: non viene MAI rimandata da sola
//   stopped    sollecito fermato perché il cliente ha risposto
// Le email delle sequenze (seq, vedi mailSequences.js) sono programmate come le altre, ma non aspettano mai una conferma
// solo perché è tardi: si spostano da sole.
// Nella stessa lista ci sono anche le risposte segnate a mano (kind: 'reply').
// Le email ricevute, e quelle scritte direttamente da Gmail, le tiene mailInbox.js in un file a parte.
import crypto from 'crypto'
import { buildMessage, newMessageId } from './mailMessage.js'
import { createInbox } from './mailInbox.js'
import { isCompared, quoteIn, quoteReply, quoteToAccept } from '../src/utils/mailAccept.js'
import { createSequences, laterTry } from './mailSequences.js'
import { isInPipeline, stageOf, stageProbability } from '../src/utils/leads.js'
import { followReplaced } from '../src/utils/calcQuotes.js'
import { markMail } from '../src/utils/siteSteps.js'
import { ACCEPT_TOKEN, asksQuote, fillAllButDates, fillDates, isMailAddress, mailAddresses, MAX_CC, missingPhotos, signRequest, unfilledFields, withCurrentDoc, withMailValues, withQuote, withQuoteDocs } from '../src/utils/mailTemplates.js'

const LATE_MS = 3 * 60 * 60 * 1000 // oltre questo ritardo (server spento) si chiede conferma
const UNDO_MS = 10 * 1000 // "Invia" aspetta qualche secondo: c'è il tempo di annullare
const RETRY_MINUTES = [5, 15, 60] // email programmate: tentativi se Gmail non risponde
const DAY_MS = 24 * 60 * 60 * 1000
const MAX_ITEMS = 20000
const MAX_TEXT = 50000
const MAX_ATTACHMENTS = 10
const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024
const CHECK_CHOICES = [1, 2, 5, 10, 15, 30, 60] // ogni quanti minuti si guarda se c'è posta nuova
const PROBLEMS = ['held', 'failed', 'uncertain']
const EDITABLE = ['draft', 'held', 'failed', 'stopped']

const fail = (message, status = 400) => Object.assign(new Error(message), { status })
const iso = (time) => new Date(time).toISOString()

const LINK_MS = 10 * 60 * 1000 // tempo per confermare su Google
const CHECK_MS = DAY_MS // ogni quanto si usa il permesso: Google lo toglie, insieme all'app, dopo sei mesi di inattività
const CHECK_RETRY_MS = 60 * 60 * 1000

// clientId e clientSecret: l'app Google dell'utente · refreshToken: il permesso dato da lui su Google
// canRead: il permesso comprende la lettura (i collegamenti fatti prima della casella di posta possono solo inviare)
// lost: Google ha tolto il permesso (password cambiata, accesso revocato…) e va ridato
// linkedAt, checkedAt, lostAt: collegato, controllato l'ultima volta, perso
const NO_LINK = { clientId: '', clientSecret: '', refreshToken: '', email: '', canRead: false, lost: false, linkedAt: '', checkedAt: '', lostAt: '' }
const DEFAULT_ACCOUNT = { ...NO_LINK, fromName: '', signature: '', dailyLimit: 50, moveToLabel: true, checkEvery: 1 }

// store: { read() → oggetto o null, write(oggetto) }
// readData(): dati del CRM · readFile(path): allegato → { name, type, content } (errore se manca)
// gmail: collegamento, invio e lettura (gmail.js) · notify({ title, body, tag }): avviso push
// inboxStore, saveFile(content, name, type) → percorso: email ricevute e loro allegati
// onContact(customerId): email inviata o ricevuta · updateCustomer(id, modifiche): cambia una scheda · dataRevision(): cambia quando cambiano le schede
export function createMail({ store, inboxStore, gmail, readData, readFile, saveFile, notify = () => {}, onContact = () => {}, updateCustomer = () => {}, dataRevision = () => '' }) {
  let state = null
  let running = false
  let again = false
  let link = null // collegamento a Gmail in corso (solo in memoria)
  let nextCheck = 0 // non ricontrollare il permesso prima di quest'ora
  let changes = 0 // cresce a ogni modifica: le schermate aperte riscaricano le email solo se serve
  const started = Date.now().toString(36)

  function load() {
    if (state) return state
    const saved = store.read() // se il file non si legge si ferma qui: riscriverlo vuoto cancellerebbe lo storico
    state = {
      account: { ...DEFAULT_ACCOUNT, ...(saved?.account || {}) },
      items: Array.isArray(saved?.items) ? saved.items : [],
    }
    // Il server si è fermato proprio durante un invio: non si può sapere se è partita
    let changed = false
    for (const item of state.items) {
      if (item.status !== 'sending') continue
      item.status = 'uncertain'
      item.error = 'Il server si è riavviato durante l\'invio. Controlla nella posta inviata se è partita.'
      changed = true
    }
    if (changed) save()
    return state
  }
  const save = () => { changes += 1; store.write(state) }
  const revision = () => `${started}-${changes}-${dataRevision()}`

  const isReady = () => { const a = load().account; return !!(a.refreshToken && a.email && !a.lost) }
  const findItem = (id) => {
    const item = load().items.find(i => i.id === id)
    if (!item) throw fail('Email non trovata: ricarica la pagina', 404)
    return item
  }
  const findCustomer = (id) => (readData()?.customers || []).find(c => String(c.id) === String(id))
  const push = (message) => Promise.resolve(notify(message)).catch(() => {})
  const contacted = (customerId) => { try { onContact(customerId) } catch (e) { console.error(`[CRM] Scheda non aggiornata dopo un'email: ${e.message}`) } }

  // ── Preventivi ──

  const changeCard = (id, updates) => { try { updateCustomer(id, updates) } catch (e) { console.error(`[CRM] Scheda non aggiornata: ${e.message}`) } }

  // Partita un'email con il preventivo: la trattativa passa a "Preventivo inviato". Mai indietro.
  function quoteSent(item) {
    const customer = findCustomer(item.customerId)
    if (!quoteIn(item, customer) || !isInPipeline(customer) || !['new', 'call'].includes(stageOf(customer))) return
    changeCard(customer.id, { leadStage: 'quote', leadProbability: stageProbability('quote'), leadUpdatedAt: iso(Date.now()) })
  }

  function stepSent(item) {
    const steps = findCustomer(item.customerId)?.siteSteps
    if (!item.templateId || !Array.isArray(steps)) return
    const next = markMail(steps, item.templateId, item.sentAt)
    if (next !== steps) changeCard(item.customerId, { siteSteps: next })
  }

  // ── Posta ricevuta ──

  const inbox = createInbox({
    store: inboxStore, gmail, saveFile,
    account: () => load().account,
    items: () => load().items,
    saveItems: () => save(),
    customers: () => readData()?.customers || null,
    onChange: () => { changes += 1 },
    onError: (e) => {
      if (e.lost && !load().account.lost) lostLink()
      else if (e.noRead && load().account.canRead) { state.account.canRead = false; save() }
    },
    // Avviso di Gmail: l'indirizzo non esiste o ha rifiutato l'email
    onBounce: (item) => {
      Object.assign(item, { bounced: true, error: 'Non consegnata: l\'indirizzo non esiste o ha rifiutato l\'email.' })
      for (const next of state.items) if (next.status === 'scheduled' && next.afterId === item.id) hold(next, 'L\'email precedente non è stata consegnata.')
      save()
      push({ title: 'Upersite CRM · email', body: `Un'email a ${findCustomer(item.customerId)?.name || item.to} non è stata consegnata.`, tag: 'mail-problems' })
    },
    onIncoming: (list, quiet) => {
      const people = new Map() // cliente → oggetto dell'ultima email
      const answers = new Map()
      for (const { message, customerIds } of list) {
        for (const id of customerIds) {
          if (!message.auto) { stopFollowups(id, message); if (!quiet) contacted(id) }
          const answer = quoteReply(message, findCustomer(id), load().items)
          if (answer) answers.set(id, answer)
          if (message.unread) people.set(id, message)
        }
      }
      if (quiet || !people.size) return
      const [id, message] = [...people].find(([who]) => answers.has(who)) || [...people][0]
      const { unread } = attention()
      const who = findCustomer(id)?.name || message.from.address
      push({
        title: answers.get(id)?.hasDocument ? `${who} ti ha mandato un documento: controlla la firma` : answers.has(id) ? `${who} accetta, ma manca la firma` : people.size === 1 ? `Nuova email da ${who}` : `Nuove email da ${who} e altri ${people.size - 1}`,
        body: [people.size === 1 ? message.subject || snippet(message.text) : '', unread > 1 ? `${unread} email da leggere` : ''].filter(Boolean).join('\n') || 'Apri il CRM per leggerla',
        tag: 'mail-new', url: people.size === 1 ? `/?email=${encodeURIComponent(id)}` : '/?email', badge: unread,
      })
    },
  })

  // Il cliente ha scritto: i solleciti che aspettavano una risposta si fermano
  function stopFollowups(customerId, message) {
    let stopped = false
    for (const item of load().items) {
      if (item.status !== 'scheduled' || !item.stopOnReply || String(item.customerId) !== String(customerId)) continue
      const previous = item.afterId ? state.items.find(i => i.id === item.afterId) : null
      if (message.date < (previous?.sentAt || item.createdAt)) continue // aveva scritto prima
      Object.assign(item, { status: 'stopped', stoppedBy: message.id })
      stopped = true
    }
    if (stopped) save()
  }

  const sentLastDay = (now) => load().items.filter(i => i.status === 'sent' && now - new Date(i.sentAt).getTime() < DAY_MS).length

  // ── Quello che vede il browser (segreto e permesso di Google non escono mai) ──

  function publicAccount() {
    const { clientId, email, canRead, lost, linkedAt, lostAt, fromName, signature, dailyLimit, moveToLabel, checkEvery } = load().account
    // Durato una settimana giusta: è la scadenza delle app Google rimaste in "Test"
    const lasted = lost ? (new Date(lostAt) - new Date(linkedAt)) / DAY_MS : 0
    const profile = readData()?.userProfile || {}
    const me = { name: fromName || profile.name || '', email: email || profile.email || '', phone: profile.phone || '', company: profile.company || '' }
    return withMailValues({ me, clientId, email, lost, testApp: lasted > 6.5 && lasted < 8.5, fromName, signature, dailyLimit, moveToLabel, checkEvery, ready: isReady(), canRead: isReady() && canRead }, readData()?.settings?.mailValues)
  }

  // Di un cliente: tutte le sue email. Senza cliente: l'elenco delle conversazioni, senza i testi.
  function snapshot(customerId) {
    const items = load().items.map(i => (i.attachments?.some(a => a.doc) && [...EDITABLE, 'scheduled'].includes(i.status) ? { ...i, attachments: i.attachments.map(currentDoc) } : i))
    const base = {
      account: publicAccount(), inbox: inbox.status(), revision: revision(),
      now: iso(Date.now()), tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }
    if (customerId) {
      return { ...base, items: items.filter(i => String(i.customerId) === String(customerId)), messages: inbox.byCustomer().get(String(customerId)) || [] }
    }
    return { ...base, items: items.map(({ body, ...item }) => ({ ...item, empty: isEmpty({ ...item, body }) })), conversations: conversations() }
  }

  // Bozza aperta e mai scritta: non compare negli elenchi
  const isEmpty = (item) => item.status === 'draft' && !item.body?.trim() && !item.attachments?.length
  const snippet = (text) => String(text || '').slice(0, 400).replace(/\[foto \d+\]/g, 'Foto').replace(ACCEPT_TOKEN, ' ').replace(/\s+/g, ' ').trim().slice(0, 140)

  // Una riga per cliente: ultima email, quante da leggere, quante da controllare
  function conversations() {
    const rows = new Map()
    const rowOf = (id) => {
      if (!rows.has(id)) rows.set(id, { customerId: id, at: '', dir: '', subject: '', snippet: '', unread: 0, problems: 0, scheduled: 0, drafts: 0 })
      return rows.get(id)
    }
    const latest = (row, at, dir, subject, text) => { if (at > row.at) Object.assign(row, { at, dir, subject, snippet: snippet(text) }) }
    for (const [id, messages] of inbox.byCustomer()) {
      const row = rowOf(id)
      for (const m of messages) if (m.unread) row.unread += 1
      const last = messages.at(-1)
      latest(row, last.date, last.dir, last.subject, last.text)
    }
    for (const item of load().items) {
      if (item.kind === 'reply' || item.gone || isEmpty(item)) continue
      const row = rowOf(String(item.customerId))
      if (PROBLEMS.includes(item.status)) row.problems += 1
      else if (item.status === 'scheduled') row.scheduled += 1
      else if (item.status === 'draft') row.drafts += 1
      latest(row, item.sentAt || item.updatedAt || item.createdAt, item.status === 'draft' ? 'draft' : 'out', item.subject, item.body)
    }
    return [...rows.values()].sort((a, b) => b.at.localeCompare(a.at))
  }

  // Numero sul pulsante Email: da leggere (unread) più quelle che aspettano una decisione. latest: l'ultima arrivata
  function attention() {
    const unread = new Map()
    for (const [customerId, messages] of inbox.byCustomer()) for (const m of messages) if (m.unread) unread.set(m.id, { customerId, m })
    const problems = load().items.filter(i => PROBLEMS.includes(i.status)).length
    const last = [...unread.values()].sort((a, b) => a.m.date.localeCompare(b.m.date)).at(-1)
    const latest = last ? { id: last.m.id, customerId: last.customerId, name: findCustomer(last.customerId)?.name || last.m.from.address, subject: last.m.subject || '', date: last.m.date } : null
    return { count: unread.size + problems, unread: unread.size, latest }
  }

  // ── Casella ──

  function setAccount(input) {
    const dailyLimit = Math.round(Number(input.dailyLimit))
    if (!(dailyLimit >= 1 && dailyLimit <= 500)) throw fail('Il limite giornaliero va da 1 a 500 email')
    Object.assign(load().account, {
      fromName: String(input.fromName ?? '').trim().slice(0, 100),
      signature: String(input.signature ?? '').replace(/\r\n/g, '\n').trim().slice(0, 2000),
      dailyLimit,
      moveToLabel: input.moveToLabel !== false,
      checkEvery: CHECK_CHOICES.includes(Number(input.checkEvery)) ? Number(input.checkEvery) : state.account.checkEvery,
    })
    save()
    inbox.soon() // il nuovo intervallo vale da subito
    return publicAccount()
  }

  // Primo passo: prepara l'indirizzo di Google dove dare il permesso. Senza dati nuovi si riusa l'app già collegata.
  function startLink({ clientId, clientSecret, origin }) {
    const { account } = load()
    const client = clientId ? { clientId: String(clientId).trim(), clientSecret: String(clientSecret || '').trim() }
      : { clientId: account.clientId, clientSecret: account.clientSecret }
    if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(client.clientId)) throw fail('L\'ID client non è valido: finisce con .apps.googleusercontent.com')
    if (!/^[\w-]{10,200}$/.test(client.clientSecret)) throw fail('Il client secret non è valido')
    let site
    try { site = new URL(origin) } catch { throw fail('Indirizzo del CRM non riconosciuto') }
    // Regola di Google: https, oppure il computer stesso
    if (site.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(site.hostname)) throw fail('Google accetta solo indirizzi https: apri il CRM dal suo indirizzo https e riprova')
    link = {
      ...client, redirectUri: `${site.origin}/api/mail/google/callback`,
      state: crypto.randomBytes(32).toString('base64url'), verifier: crypto.randomBytes(48).toString('base64url'),
      expires: Date.now() + LINK_MS, status: 'waiting', error: '',
    }
    return { url: gmail.authUrl({ ...link, email: account.email }) }
  }

  // Secondo passo: Google rimanda qui il browser. Vale una volta sola, e solo con lo `state` appena creato
  // (casuale, lo conosce solo chi ha premuto "Collega Gmail"): per questo la rotta non richiede la sessione.
  async function finishLink({ state: given, code, error }) {
    const current = link
    if (!current || current.status !== 'waiting' || !given || given !== current.state || Date.now() > current.expires) {
      throw fail('Richiesta scaduta o già usata: torna nel CRM e premi di nuovo "Collega Gmail"')
    }
    current.state = '' // da qui in poi non è più utilizzabile
    try {
      if (error || !code) throw fail(error === 'access_denied' ? 'Su Google hai annullato: Gmail non è stato collegato' : `Google non ha dato il permesso${error ? ` (${String(error).slice(0, 80)})` : ''}`)
      const { refreshToken, email } = await gmail.exchange({ ...current, code })
      const { clientId, clientSecret } = current
      Object.assign(load().account, { clientId, clientSecret, refreshToken, email, canRead: true, lost: false, lostAt: '', linkedAt: iso(Date.now()), checkedAt: iso(Date.now()) })
      nextCheck = 0
      save()
      inbox.soon()
      current.status = 'done'
      return { email }
    } catch (e) {
      Object.assign(current, { status: 'error', error: e.message })
      throw fail(e.message)
    }
  }

  function linkStatus() {
    if (!link) return { status: 'none' }
    if (link.status === 'waiting' && Date.now() > link.expires) return { status: 'error', error: 'Tempo scaduto: riprova' }
    return { status: link.status, error: link.error }
  }

  async function removeAccount() {
    const { refreshToken } = load().account
    const waiting = state.items.filter(i => i.status === 'scheduled')
    for (const item of waiting) hold(item, 'Gmail è stato scollegato')
    // Nome e firma restano: servono ai modelli
    Object.assign(state.account, NO_LINK)
    link = null
    save()
    const revoked = refreshToken ? await gmail.revoke(refreshToken) : true
    return { ...publicAccount(), revoked }
  }

  // Google ha tolto il permesso: finché non lo si ridà non si prova più a inviare
  async function sendWithGmail(message, threadId) {
    const { account } = state
    const token = account.refreshToken
    try {
      return await gmail.send(account, message, threadId)
    } catch (e) {
      if (e.lost && account.refreshToken === token) markLost(Date.now())
      throw e
    }
  }

  function markLost(now) {
    Object.assign(state.account, { lost: true, lostAt: iso(now) })
    save()
  }

  function lostLink(now = Date.now()) {
    markLost(now)
    push({ title: 'Upersite CRM · email', body: 'Google ha scollegato Gmail: ricollegalo in Email → Casella.', tag: 'mail-link' })
  }

  // Una volta al giorno: tiene vivo il permesso anche se non si invia niente, e avvisa subito se Google l'ha tolto
  async function keepAlive(now = Date.now()) {
    const { account } = load()
    if (!isReady() || now < nextCheck || now - new Date(account.checkedAt || 0).getTime() < CHECK_MS) return
    nextCheck = now + CHECK_RETRY_MS // Google non risponde: si riprova tra un'ora
    const token = account.refreshToken
    let lost = false
    try { await gmail.check(account) } catch (e) {
      if (!e.lost) return
      lost = true
    }
    if (account.refreshToken !== token || account.lost) return // nel frattempo è stato scollegato o ricollegato
    if (!lost) { account.checkedAt = iso(now); save(); return }
    lostLink(now)
  }

  async function testAccount() {
    if (!isReady()) throw fail('Collega prima Gmail')
    const { email, fromName } = state.account
    const message = buildMessage({
      from: { name: fromName, address: email }, to: email, subject: 'Prova di invio da Upersite CRM',
      text: 'Gmail è collegato: da adesso puoi inviare e programmare le email dal CRM.', messageId: newMessageId(email),
    })
    try { await sendWithGmail(message) } catch (e) { throw Object.assign(fail(e.message, 424), { link: e.link }) }
    return { sentTo: email }
  }

  // ── Bozze ──

  const currentDoc = (a) => withCurrentDoc(a, readData()?.settings?.mailDocs)

  function cleanAttachments(list) {
    if (!Array.isArray(list)) return []
    if (list.length > MAX_ATTACHMENTS) throw fail(`Al massimo ${MAX_ATTACHMENTS} allegati`)
    return list.map(a => ({
      name: String(a?.name || 'allegato').slice(0, 200), path: String(a?.path || ''),
      ...(a?.doc ? { doc: String(a.doc).slice(0, 60) } : {}),
      ...(a?.quote === true ? { quote: true } : {}), // il preventivo del cliente: senza path è ancora da scegliere
      // Foto dentro il testo: numero usato in [foto 1] e larghezza in pixel
      ...(Number.isInteger(a?.photo) && a.photo > 0 && a.photo < 100 ? { photo: a.photo, width: Math.min(Math.max(Math.round(Number(a.width)) || 0, 0), 5000) } : {}),
    })).map(currentDoc).filter(a => a.path || a.quote)
  }

  // Crea o aggiorna una bozza. Un'email ferma o non riuscita, se la modifichi, torna bozza.
  function saveDraft(input) {
    const s = load()
    const fields = cleanFields(input)
    if (input.id) {
      const item = findItem(input.id)
      if (!EDITABLE.includes(item.status)) throw fail('Questa email non si può più modificare: ricarica la pagina', 409)
      Object.assign(item, fields, { status: 'draft', updatedAt: iso(Date.now()) })
      for (const key of ['error', 'sendAt', 'retryAt', 'attempts', 'stoppedBy', 'quick']) delete item[key]
      save()
      return item
    }
    if (!findCustomer(input.customerId)) throw fail('Salva prima la scheda del cliente', 409)
    if (s.items.length >= MAX_ITEMS) throw fail('Archivio delle email pieno: elimina quelle che non servono')
    const now = iso(Date.now())
    const previous = input.afterId ? s.items.find(i => i.id === input.afterId && String(i.customerId) === String(input.customerId)) : null
    const item = {
      id: crypto.randomUUID(), customerId: input.customerId, ...fields, status: 'draft', createdAt: now, updatedAt: now,
      ...(previous ? { afterId: previous.id } : {}),
      ...(input.replyTo && inbox.find(String(input.replyTo)) ? { replyTo: String(input.replyTo) } : {}),
    }
    s.items.push(item)
    save()
    return item
  }

  function cleanFields(input) {
    return {
      to: String(input.to ?? '').trim().slice(0, 254),
      cc: String(input.cc ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, 3000),
      subject: String(input.subject ?? '').replace(/[\r\n]+/g, ' ').slice(0, 300),
      body: String(input.body ?? '').replace(/\r\n/g, '\n').slice(0, MAX_TEXT),
      attachments: cleanAttachments(input.attachments),
      templateId: String(input.templateId || '').slice(0, 60),
      templateName: String(input.templateName || '').slice(0, 100),
      kind: ['brief', 'followup', 'other'].includes(input.kind) ? input.kind : 'other',
      packageId: ['base', 'pro', 'premium'].includes(input.packageId) ? input.packageId : '',
      stopOnReply: input.stopOnReply === true,
    }
  }

  // Controlli prima di mettere un'email in partenza
  function checkSendable(item) {
    if (!isReady()) throw fail('Collega prima Gmail: Email → Casella', 409)
    if (!EDITABLE.includes(item.status)) throw fail('Questa email è già in partenza o inviata: ricarica la pagina', 409)
    checkContent(item)
  }

  function checkContent(item) {
    if (!isMailAddress(item.to)) throw fail('L\'indirizzo del destinatario non è valido')
    const cc = mailAddresses(item.cc)
    const wrong = cc.find(a => !isMailAddress(a))
    if (wrong) throw fail(`L'indirizzo in CC non è valido: ${wrong}`)
    if (cc.length > MAX_CC) throw fail(`Al massimo ${MAX_CC} indirizzi in CC`)
    if (!item.subject.trim()) throw fail('Scrivi l\'oggetto')
    if (!item.body.trim()) throw fail('Scrivi il testo')
    const missing = unfilledFields(fillDates(item.subject), fillDates(item.body))
    if (missing.length) throw fail(`Ci sono campi da completare: ${missing.map(m => m.token).join(', ')}`)
    item.attachments = followReplaced(item.attachments, findCustomer(item.customerId))
    const photos = missingPhotos(item.body, item.attachments)
    if (asksQuote({ body: item.body }) && !quoteToAccept(item, findCustomer(item.customerId))) throw fail('Manca il preventivo: crealo e riprova')
    if (photos.length) throw fail(`Manca la foto per ${photos.join(', ')}: aggiungila o togli il segno dal testo`)
    loadAttachments(item)
  }

  function loadAttachments(item) {
    item.attachments = followReplaced(item.attachments.map(currentDoc), findCustomer(item.customerId))
    const files = item.attachments.map(a => {
      if (!a.path) throw fail('Manca il preventivo: crealo e riprova')
      try { return { ...readFile(a.path), ...a } } catch { throw fail(`Allegato non trovato: ${a.name}`) }
    })
    if (files.reduce((sum, f) => sum + f.content.length, 0) > MAX_ATTACHMENT_BYTES) throw fail('Gli allegati superano 15 MB: molti servizi di posta li rifiutano')
    return files
  }

  function schedule(id, sendAt, extra = {}) {
    const item = findItem(id)
    checkSendable(item)
    for (const key of ['error', 'retryAt', 'attempts', 'stoppedBy', 'quick']) delete item[key]
    Object.assign(item, { status: 'scheduled', sendAt: iso(sendAt), updatedAt: iso(Date.now()) }, extra)
    save()
    return item
  }

  // "Invia": stesso percorso delle programmate, ma parte tra pochi secondi (il tempo di annullare)
  function sendNow(id) {
    const now = Date.now()
    if (sentLastDay(now) >= load().account.dailyLimit) throw fail(`Hai raggiunto il limite di ${load().account.dailyLimit} email in 24 ore. Puoi programmarla o alzare il limite in Email → Casella.`, 429)
    const item = schedule(id, now + UNDO_MS, { quick: true })
    sendSoon()
    return item
  }
  const sendSoon = () => setTimeout(() => { tick().catch(e => console.error(`[CRM] Email non inviate: ${e.message}`)) }, UNDO_MS + 50)

  // clock: "2026-12-28T09:00", ora del server
  function scheduleAt(id, clock) {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(clock))) throw fail('Scegli giorno e ora')
    const at = new Date(clock).getTime() // senza fuso: è l'ora del server
    if (!Number.isFinite(at)) throw fail('Scegli giorno e ora')
    if (at < Date.now() + 30000) throw fail('Scegli un orario futuro')
    if (at > Date.now() + 366 * DAY_MS) throw fail('Puoi programmare fino a un anno')
    return schedule(id, at)
  }

  function cancel(id) {
    const item = findItem(id)
    if (item.status !== 'scheduled') throw fail(item.status === 'sending' || item.status === 'sent' ? 'Troppo tardi: l\'email è già partita' : 'Questa email non è programmata', 409)
    item.status = 'draft'
    for (const key of ['sendAt', 'retryAt', 'attempts', 'error', 'quick']) delete item[key]
    save()
    return item
  }

  function remove(id) {
    const item = findItem(id)
    if (item.status === 'sending') throw fail('L\'email è in partenza: riprova tra poco', 409)
    state.items = state.items.filter(i => i.id !== id)
    save()
  }

  // Email incerta: l'utente ha controllato nella posta inviata
  function resolve(id, wasSent) {
    const item = findItem(id)
    if (item.status !== 'uncertain') throw fail('Questa email non è da controllare', 409)
    delete item.error
    if (wasSent) {
      Object.assign(item, { status: 'sent', sentAt: item.lastTryAt || item.sendAt || iso(Date.now()) })
      if (item.seq) sequences.replan(item)
      quoteSent(item)
      stepSent(item)
    }
    else item.status = 'draft'
    save()
    return item
  }

  // ── Sequenze: email già scritte che partono da sole (mailSequences.js) ──

  const sequences = createSequences({
    items: () => load().items, save, findCustomer, account: publicAccount, firstDelay: UNDO_MS, check: checkContent,
    makeItem: ({ customer, subject, body, attachments }) => {
      if (load().items.length >= MAX_ITEMS) throw fail('Archivio delle email pieno: elimina quelle che non servono')
      const { signature, me } = publicAccount()
      const fill = (text) => fillAllButDates(text, { customer, packageId: '', signature, me })
      const now = iso(Date.now())
      return { id: crypto.randomUUID(), customerId: customer.id, ...cleanFields({ to: customer.email, subject: fill(subject), body: fill(body), attachments: withQuoteDocs(withQuote(attachments, customer), readData()?.settings?.mailDocs, customer) }), status: 'draft', createdAt: now, updatedAt: now }
    },
  })
  function startSequence(input) {
    const result = sequences.start(input)
    if (result.started.length) sendSoon()
    return result
  }
  function stopSequence(run) {
    const gone = sequences.stop(run)
    state.items = state.items.filter(i => !gone.has(i.id))
    save()
  }

  // ── Il cliente ha risposto: i solleciti programmati si fermano ──

  function markReply(customerId) {
    const s = load()
    if (!findCustomer(customerId)) throw fail('Cliente non trovato', 404)
    const reply = { id: crypto.randomUUID(), kind: 'reply', customerId, status: 'reply', createdAt: iso(Date.now()) }
    for (const item of s.items) {
      if (item.status === 'scheduled' && item.stopOnReply && String(item.customerId) === String(customerId)) {
        Object.assign(item, { status: 'stopped', stoppedBy: reply.id })
      }
    }
    s.items.push(reply)
    save()
    return reply
  }

  function undoReply(id) {
    const reply = findItem(id)
    if (reply.kind !== 'reply') throw fail('Non trovato', 404)
    for (const item of state.items) {
      if (item.status !== 'stopped' || item.stoppedBy !== id) continue
      delete item.stoppedBy
      // Riparte solo se l'ora non è già passata
      item.status = new Date(item.sendAt).getTime() > Date.now() ? 'scheduled' : 'draft'
    }
    state.items = state.items.filter(i => i.id !== id)
    save()
  }

  // ── Invio ──

  function hold(item, reason) {
    item.status = 'held'
    item.error = reason
    delete item.retryAt
  }

  // Motivo per cui un'email arrivata alla sua ora non deve partire da sola (null = può partire).
  // `wait`: passa da solo, quindi un'email di una sequenza riprova più tardi invece di chiedere conferma.
  function blocker(item, now) {
    if (now - new Date(item.retryAt || item.sendAt).getTime() > LATE_MS) return { wait: true, reason: 'Non è partita all\'ora prevista (server spento o Gmail non raggiungibile): conferma se vuoi ancora inviarla.' }
    const customer = findCustomer(item.customerId)
    if (!customer) return { reason: 'Il cliente non è più nel CRM.' }
    if (customer.archivedAt) return { reason: 'Il cliente è archiviato.' }
    if (item.afterId) {
      const previous = state.items.find(i => i.id === item.afterId)
      if (previous && previous.status !== 'sent') return { wait: true, reason: 'L\'email precedente non è partita.' }
    }
    if (!isReady()) return { wait: true, reason: 'Gmail non è collegato.' }
    if (sentLastDay(now) >= state.account.dailyLimit) return { wait: true, reason: `Limite di ${state.account.dailyLimit} email in 24 ore raggiunto.` }
    return null
  }

  async function deliver(item, files) {
    const { account } = state
    if (item.seq) Object.assign(item, { subject: fillDates(item.subject), body: fillDates(item.body) })
    const previous = item.afterId ? state.items.find(i => i.id === item.afterId) : null
    const messageId = newMessageId(account.email)
    // Stessa conversazione: in risposta a un'email ricevuta, oppure dopo una già inviata alla stessa persona
    const received = item.replyTo ? inbox.find(item.replyTo) : null
    const thread = received ? { id: received.threadId, inReplyTo: received.messageId, references: received.references }
      : previous?.to === item.to ? { id: previous.threadId, inReplyTo: previous.rfcId || previous.messageId, references: [] } : {}
    const quote = quoteToAccept(item, findCustomer(item.customerId))
    const message = buildMessage({
      ...(quote ? { accept: signRequest(isCompared(findCustomer(item.customerId), quote), readData()?.settings?.mailValues) } : {}),
      from: { name: account.fromName, address: account.email },
      to: item.to, cc: mailAddresses(item.cc).filter(a => a.toLowerCase() !== item.to.toLowerCase()), subject: item.subject, text: item.body, attachments: files, messageId,
      inReplyTo: thread.inReplyTo, references: thread.references,
    })
    // Segnata PRIMA di contattare Gmail: se il CRM si ferma qui, non verrà rimandata da sola
    Object.assign(item, { status: 'sending', messageId, lastTryAt: iso(Date.now()) })
    delete item.retryAt
    save()
    return sendWithGmail(message, thread.id)
  }

  async function tick(now = Date.now()) {
    if (running) { again = true; return }
    running = true
    const problems = []
    try {
      load()
      const due = state.items
        .filter(i => i.status === 'scheduled' && new Date(i.retryAt || i.sendAt).getTime() <= now)
        // I solleciti per ultimi: prima si guarda se il cliente ha risposto
        .sort((a, b) => !!a.stopOnReply - !!b.stopOnReply || a.sendAt.localeCompare(b.sendAt))
      let checked = !inbox.isActive()
      if (due.length && !readData()) return // dati non leggibili in questo momento: si riprova al prossimo giro
      for (const item of due) {
        if (item.status !== 'scheduled') continue // annullata mentre partivano le altre
        const late = now - new Date(item.retryAt || item.sendAt).getTime() > LATE_MS
        if (item.stopOnReply && !item.quick && !checked && !late) {
          // Posta non raggiungibile: il sollecito aspetta il prossimo controllo
          if (!(await inbox.sync({ now, force: true })) && inbox.isActive()) break
          checked = true
          if (item.status !== 'scheduled') continue // ha risposto
        }
        const block = blocker(item, now)
        if (block?.wait && item.seq) { item.retryAt = laterTry(item, now); save(); continue }
        if (block) { hold(item, block.reason); save(); problems.push(item); continue }
        let files
        try { files = loadAttachments(item) } catch (e) { hold(item, e.message); save(); problems.push(item); continue }
        let sent
        try {
          sent = await deliver(item, files)
        } catch (e) {
          const attempts = (item.attempts || 0) + 1
          item.error = e.message
          if (e.uncertain) item.status = 'uncertain'
          else if (e.permanent || item.quick || attempts > RETRY_MINUTES.length) item.status = 'failed'
          else Object.assign(item, { status: 'scheduled', attempts, retryAt: iso(Date.now() + RETRY_MINUTES[attempts - 1] * 60000) })
          save()
          console.error(`[CRM] Email non inviata (${item.status}): ${e.message}`)
          if (item.status !== 'scheduled') problems.push(item)
          continue
        }
        // Fuori dal try: un errore nel salvare non deve far sembrare non inviata un'email già partita
        Object.assign(item, { status: 'sent', sentAt: iso(Date.now()), ...(sent?.id ? { gmailId: sent.id, threadId: sent.threadId } : {}) })
        for (const key of ['error', 'attempts', 'quick']) delete item[key]
        if (item.seq) sequences.replan(item)
        save()
        console.log('[CRM] Email inviata')
        contacted(item.customerId)
        quoteSent(item)
        stepSent(item)
        inbox.soon()
      }
    } finally {
      running = false
      const unattended = problems.filter(i => !i.quick) // chi ha premuto "Invia" vede l'errore sullo schermo
      if (unattended.length) {
        push({
          title: 'Upersite CRM · email',
          body: unattended.length === 1 ? 'Un\'email programmata non è partita: controllala nel CRM.' : `${unattended.length} email programmate non sono partite: controllale nel CRM.`,
          tag: 'mail-problems',
        })
      }
      if (again) { again = false; setTimeout(() => { tick().catch(e => console.error(`[CRM] Email non inviate: ${e.message}`)) }, 0) }
    }
  }

  // ── Backup: lo storico sì, il collegamento a Gmail no ──

  const BACKUP_PREFS = ['fromName', 'signature', 'dailyLimit', 'moveToLabel', 'checkEvery']
  const exportHistory = () => ({ items: load().items, messages: inbox.exportMessages(), prefs: Object.fromEntries(BACKUP_PREFS.map(k => [k, load().account[k]])) })

  // Dal backup si aggiungono solo le email che mancano; quelle in programma restano ferme fino a una conferma
  function importHistory(history) {
    const s = load()
    const known = new Set(s.items.map(i => i.id))
    const added = (Array.isArray(history?.items) ? history.items : []).filter(i => i && typeof i.id === 'string' && !known.has(i.id))
    for (const item of added) {
      const copy = { ...item }
      if (copy.status === 'scheduled' || copy.status === 'sending') hold(copy, 'Arriva da un backup: controlla se è già partita prima di inviarla.')
      s.items.push(copy)
    }
    if (history?.prefs && typeof history.prefs === 'object') setAccount({ ...s.account, ...Object.fromEntries(BACKUP_PREFS.filter(k => history.prefs[k] !== undefined).map(k => [k, history.prefs[k]])) })
    else if (added.length) save()
    return added.length + inbox.importMessages(history?.messages)
  }

  return {
    snapshot, attention, setAccount, startLink, finishLink, linkStatus, removeAccount, testAccount, saveDraft, sendNow, scheduleAt, cancel, remove, resolve,
    markReply, undoReply, tick, keepAlive, exportHistory, importHistory, revision, markRead: inbox.markRead,
    startSequence, stopSequence,
    sync: (options) => inbox.sync(options), checkInbox: (now) => inbox.maybeSync(now),
  }
}
