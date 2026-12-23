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
// Nella stessa lista ci sono anche le risposte segnate a mano (kind: 'reply').
import crypto from 'crypto'
import { buildMessage, newMessageId } from './mailMessage.js'
import { isMailAddress, unfilledFields } from '../src/utils/mailTemplates.js'

const LATE_MS = 3 * 60 * 60 * 1000 // oltre questo ritardo (server spento) si chiede conferma
const UNDO_MS = 10 * 1000 // "Invia" aspetta qualche secondo: c'è il tempo di annullare
const RETRY_MINUTES = [5, 15, 60] // email programmate: tentativi se Gmail non risponde
const DAY_MS = 24 * 60 * 60 * 1000
const MAX_ITEMS = 20000
const MAX_TEXT = 50000
const MAX_ATTACHMENTS = 10
const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024
const EDITABLE = ['draft', 'held', 'failed', 'stopped']

const fail = (message, status = 400) => Object.assign(new Error(message), { status })
const iso = (time) => new Date(time).toISOString()

const LINK_MS = 10 * 60 * 1000 // tempo per confermare su Google
const CHECK_MS = DAY_MS // ogni quanto si usa il permesso: Google lo toglie, insieme all'app, dopo sei mesi di inattività
const CHECK_RETRY_MS = 60 * 60 * 1000

// clientId e clientSecret: l'app Google dell'utente · refreshToken: il permesso di inviare, dato da lui su Google
// lost: Google ha tolto il permesso (password cambiata, accesso revocato…) e va ridato
// linkedAt, checkedAt, lostAt: collegato, controllato l'ultima volta, perso
const NO_LINK = { clientId: '', clientSecret: '', refreshToken: '', email: '', lost: false, linkedAt: '', checkedAt: '', lostAt: '' }
const DEFAULT_ACCOUNT = { ...NO_LINK, fromName: '', signature: '', dailyLimit: 50 }

// store: { read() → oggetto o null, write(oggetto) }
// readData(): dati del CRM · readFile(path): allegato → { name, type, content } (errore se manca)
// gmail: collegamento e invio (gmail.js) · notify({ title, body, tag }): avviso push · onSent(customerId)
export function createMail({ store, gmail, readData, readFile, notify = () => {}, onSent = () => {} }) {
  let state = null
  let running = false
  let again = false
  let link = null // collegamento a Gmail in corso (solo in memoria)
  let nextCheck = 0 // non ricontrollare il permesso prima di quest'ora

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
  const save = () => store.write(state)

  const isReady = () => { const a = load().account; return !!(a.refreshToken && a.email && !a.lost) }
  const findItem = (id) => {
    const item = load().items.find(i => i.id === id)
    if (!item) throw fail('Email non trovata: ricarica la pagina', 404)
    return item
  }
  const findCustomer = (id) => (readData()?.customers || []).find(c => String(c.id) === String(id))
  const sentLastDay = (now) => load().items.filter(i => i.status === 'sent' && now - new Date(i.sentAt).getTime() < DAY_MS).length

  // ── Quello che vede il browser (segreto e permesso di Google non escono mai) ──

  function publicAccount() {
    const { clientId, email, lost, linkedAt, lostAt, fromName, signature, dailyLimit } = load().account
    // Durato una settimana giusta: è la scadenza delle app Google rimaste in "Test"
    const lasted = lost ? (new Date(lostAt) - new Date(linkedAt)) / DAY_MS : 0
    return { clientId, email, lost, testApp: lasted > 6.5 && lasted < 8.5, fromName, signature, dailyLimit, ready: isReady() }
  }

  function snapshot(customerId) {
    const items = load().items
    return {
      account: publicAccount(),
      items: customerId ? items.filter(i => String(i.customerId) === String(customerId)) : items,
      now: iso(Date.now()),
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }
  }

  // Quante email aspettano una decisione (numero sul pulsante in basso)
  const attention = () => ({ count: load().items.filter(i => ['held', 'failed', 'uncertain'].includes(i.status)).length })

  // ── Casella ──

  function setAccount(input) {
    const dailyLimit = Math.round(Number(input.dailyLimit))
    if (!(dailyLimit >= 1 && dailyLimit <= 500)) throw fail('Il limite giornaliero va da 1 a 500 email')
    Object.assign(load().account, {
      fromName: String(input.fromName ?? '').trim().slice(0, 100),
      signature: String(input.signature ?? '').replace(/\r\n/g, '\n').trim().slice(0, 2000),
      dailyLimit,
    })
    save()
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
      Object.assign(load().account, { clientId, clientSecret, refreshToken, email, lost: false, lostAt: '', linkedAt: iso(Date.now()), checkedAt: iso(Date.now()) })
      nextCheck = 0
      save()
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
  async function sendWithGmail(message) {
    const { account } = state
    const token = account.refreshToken
    try {
      await gmail.send(account, message)
    } catch (e) {
      if (e.lost && account.refreshToken === token) markLost(Date.now())
      throw e
    }
  }

  function markLost(now) {
    Object.assign(state.account, { lost: true, lostAt: iso(now) })
    save()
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
    markLost(now)
    Promise.resolve(notify({ title: 'Upersite CRM · email', body: 'Google ha scollegato Gmail: ricollegalo in Email → Casella.', tag: 'mail-link' })).catch(() => {})
  }

  async function testAccount() {
    if (!isReady()) throw fail('Collega prima Gmail')
    const { email, fromName } = state.account
    const message = buildMessage({
      from: { name: fromName, address: email }, to: email, subject: 'Prova di invio da Upersite CRM',
      text: 'Gmail è collegato: da adesso puoi inviare e programmare le email dal CRM.', messageId: newMessageId(email),
    })
    try { await sendWithGmail(message) } catch (e) { throw Object.assign(fail(e.message, 502), { link: e.link }) }
    return { sentTo: email }
  }

  // ── Bozze ──

  function cleanAttachments(list) {
    if (!Array.isArray(list)) return []
    if (list.length > MAX_ATTACHMENTS) throw fail(`Al massimo ${MAX_ATTACHMENTS} allegati`)
    return list.map(a => ({ name: String(a?.name || 'allegato').slice(0, 200), path: String(a?.path || '') })).filter(a => a.path)
  }

  // Crea o aggiorna una bozza. Un'email ferma o non riuscita, se la modifichi, torna bozza.
  function saveDraft(input) {
    const s = load()
    const fields = {
      to: String(input.to ?? '').trim().slice(0, 254),
      subject: String(input.subject ?? '').replace(/[\r\n]+/g, ' ').slice(0, 300),
      body: String(input.body ?? '').replace(/\r\n/g, '\n').slice(0, MAX_TEXT),
      attachments: cleanAttachments(input.attachments),
      templateId: String(input.templateId || '').slice(0, 60),
      templateName: String(input.templateName || '').slice(0, 100),
      kind: ['brief', 'followup', 'other'].includes(input.kind) ? input.kind : 'other',
      packageId: ['base', 'pro', 'premium'].includes(input.packageId) ? input.packageId : '',
      stopOnReply: input.stopOnReply === true,
    }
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
    }
    s.items.push(item)
    save()
    return item
  }

  // Controlli prima di mettere un'email in partenza
  function checkSendable(item) {
    if (!isReady()) throw fail('Collega prima Gmail: Email → Casella', 409)
    if (!EDITABLE.includes(item.status)) throw fail('Questa email è già in partenza o inviata: ricarica la pagina', 409)
    if (!isMailAddress(item.to)) throw fail('L\'indirizzo del destinatario non è valido')
    if (!item.subject.trim()) throw fail('Scrivi l\'oggetto')
    if (!item.body.trim()) throw fail('Scrivi il testo')
    const missing = unfilledFields(item.subject, item.body)
    if (missing.length) throw fail(`Ci sono campi da completare: ${missing.map(m => m.token).join(', ')}`)
    loadAttachments(item)
  }

  function loadAttachments(item) {
    const files = item.attachments.map(a => {
      try { return { ...readFile(a.path), name: a.name } } catch { throw fail(`Allegato non trovato: ${a.name}`) }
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
    setTimeout(() => { tick().catch(e => console.error(`[CRM] Email non inviate: ${e.message}`)) }, UNDO_MS + 50)
    return item
  }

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
    if (wasSent) Object.assign(item, { status: 'sent', sentAt: item.lastTryAt || item.sendAt || iso(Date.now()) })
    else item.status = 'draft'
    save()
    return item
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

  // Motivo per cui un'email arrivata alla sua ora non deve partire da sola (null = può partire)
  function blocker(item, now) {
    if (now - new Date(item.retryAt || item.sendAt).getTime() > LATE_MS) return 'Il server era spento all\'ora prevista: conferma se vuoi ancora inviarla.'
    const customer = findCustomer(item.customerId)
    if (!customer) return 'Il cliente non è più nel CRM.'
    if (customer.archivedAt) return 'Il cliente è archiviato.'
    if (item.afterId) {
      const previous = state.items.find(i => i.id === item.afterId)
      if (previous && previous.status !== 'sent') return 'L\'email precedente non è partita.'
    }
    if (!isReady()) return 'Gmail non è collegato.'
    if (sentLastDay(now) >= state.account.dailyLimit) return `Limite di ${state.account.dailyLimit} email in 24 ore raggiunto.`
    return null
  }

  async function deliver(item, files) {
    const { account } = state
    const previous = item.afterId ? state.items.find(i => i.id === item.afterId) : null
    const messageId = newMessageId(account.email)
    const message = buildMessage({
      from: { name: account.fromName, address: account.email },
      to: item.to, subject: item.subject, text: item.body, attachments: files, messageId,
      inReplyTo: previous?.to === item.to ? previous.messageId : undefined,
    })
    // Segnata PRIMA di contattare Gmail: se il CRM si ferma qui, non verrà rimandata da sola
    Object.assign(item, { status: 'sending', messageId, lastTryAt: iso(Date.now()) })
    delete item.retryAt
    save()
    await sendWithGmail(message)
  }

  async function tick(now = Date.now()) {
    if (running) { again = true; return }
    running = true
    const problems = []
    try {
      load()
      const due = state.items
        .filter(i => i.status === 'scheduled' && new Date(i.retryAt || i.sendAt).getTime() <= now)
        .sort((a, b) => a.sendAt.localeCompare(b.sendAt))
      if (due.length && !readData()) return // dati non leggibili in questo momento: si riprova al prossimo giro
      for (const item of due) {
        if (item.status !== 'scheduled') continue // annullata mentre partivano le altre
        const reason = blocker(item, now)
        if (reason) { hold(item, reason); save(); problems.push(item); continue }
        let files
        try { files = loadAttachments(item) } catch (e) { hold(item, e.message); save(); problems.push(item); continue }
        try {
          await deliver(item, files)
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
        Object.assign(item, { status: 'sent', sentAt: iso(Date.now()) })
        for (const key of ['error', 'attempts', 'quick']) delete item[key]
        save()
        console.log('[CRM] Email inviata')
        try { onSent(item.customerId) } catch (e) { console.error(`[CRM] Scheda non aggiornata dopo l'invio: ${e.message}`) }
      }
    } finally {
      running = false
      const unattended = problems.filter(i => !i.quick) // chi ha premuto "Invia" vede l'errore sullo schermo
      if (unattended.length) {
        Promise.resolve(notify({
          title: 'Upersite CRM · email',
          body: unattended.length === 1 ? 'Un\'email programmata non è partita: controllala nel CRM.' : `${unattended.length} email programmate non sono partite: controllale nel CRM.`,
          tag: 'mail-problems',
        })).catch(() => {})
      }
      if (again) { again = false; setTimeout(() => { tick().catch(e => console.error(`[CRM] Email non inviate: ${e.message}`)) }, 0) }
    }
  }

  // ── Backup: lo storico sì, il collegamento a Gmail no ──

  const exportHistory = () => ({ items: load().items })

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
    if (added.length) save()
    return added.length
  }

  return {
    snapshot, attention, setAccount, startLink, finishLink, linkStatus, removeAccount, testAccount, saveDraft, sendNow, scheduleAt, cancel, remove, resolve,
    markReply, undoReply, tick, keepAlive, exportHistory, importHistory,
  }
}
