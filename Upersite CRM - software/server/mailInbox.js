// Posta dei clienti: copia in crm_inbox.json (cifrato come i dati) le email scambiate con gli indirizzi delle schede.
//
// Cosa si chiede a Gmail:
//   1. "È arrivato qualcosa?" (history: solo codici, nessun contenuto)
//   2. se sì, le email da o verso gli indirizzi dei clienti, e le risposte nelle conversazioni con loro
// Le altre email della casella non vengono mai aperte.
//
// Quelle arrivate dopo il collegamento si possono spostare dalla posta in arrivo all'etichetta "CRM".
import { Buffer } from 'buffer'
import { parseMessage } from './mailParse.js'

const DAY_MS = 24 * 60 * 60 * 1000
const MINUTE_MS = 60 * 1000
const RETRY_MS = 5 * 60 * 1000 // dopo un errore
const SETTLE_MS = 3 * 60 * 1000 // la ricerca di Gmail può arrivare un po' dopo l'email: si ricontrolla per qualche minuto
const OVERLAP_MS = 2 * DAY_MS
const HISTORY_DAYS = 365 // quanto indietro si va per un indirizzo nuovo
const BACKFILL_BUDGET_MS = 60 * 1000 // conversazioni passate: un po' alla volta
const MAX_PER_SEARCH = 500
const THREAD_DAYS = 45
const MAX_THREADS = 40
const MAX_OLD_FILE = 5 * 1024 * 1024 // allegati grandi delle email passate: restano in Gmail
const LABEL = 'CRM'
const SAFE_ADDRESS = /^[a-z0-9._+'-]+@[a-z0-9.-]+$/ // nelle ricerche di Gmail gli altri caratteri hanno un significato

const lower = (address) => String(address || '').trim().toLowerCase()
export const addressesOf = (customer) => [customer?.email, ...(customer?.extraEmails || [])].map(lower).filter(a => SAFE_ADDRESS.test(a))

// store: { read(), write() } · account(): collegamento a Gmail · items(): email scritte dal CRM (saveItems() le salva)
// customers(): schede (null se non leggibili) · saveFile(content, name, type) → percorso
// onIncoming([{ message, customerIds }]) · onBounce(item, message) · onError(e): permesso tolto o mancante
export function createInbox({ store, gmail, account, items, saveItems, customers, saveFile, onIncoming = () => {}, onBounce = () => {}, onError = () => {}, onChange = () => {} }) {
  let state = null
  let running = null
  let nextSync = 0
  let searchUntil = 0
  let threadsDue = true
  let trashDue = true
  let error = ''
  let importing = 0 // indirizzi di cui manca ancora la posta passata
  const ignored = new Set() // email guardate e scartate: non si riaprono
  const failures = new Map()

  function load() {
    if (state) return state
    const saved = store.read()
    state = { mailbox: '', since: '', historyId: '', searchedAt: 0, addresses: [], labelId: '', toFile: [], toRead: [], ...(saved || {}), messages: Array.isArray(saved?.messages) ? saved.messages : [] }
    return state
  }
  const save = () => { store.write(state); onChange() }
  const isActive = () => { const a = account(); return !!(a.refreshToken && a.canRead && !a.lost) }

  // ── Di chi è un'email ──

  // Prima la conversazione (iniziata dal CRM con quel cliente), poi l'indirizzo. Lo stesso indirizzo può stare in più schede.
  function ownership(list) {
    const byAddress = new Map()
    for (const c of list) for (const a of new Set(addressesOf(c))) byAddress.set(a, [...(byAddress.get(a) || []), c])
    for (const [address, owners] of byAddress) {
      const active = owners.filter(c => !c.archivedAt)
      byAddress.set(address, (active.length ? active : owners).map(c => String(c.id)))
    }
    const known = new Set(list.map(c => String(c.id)))
    const byThread = new Map(items().filter(i => i.threadId).map(i => [i.threadId, String(i.customerId)]))
    return (message) => {
      const id = byThread.get(message.threadId) || message.customerId
      return id && known.has(id) ? [id] : byAddress.get(message.address) || []
    }
  }

  // ── Ricerca ──

  function chunks(addresses) {
    const result = []
    let size = Infinity
    for (const address of addresses) {
      const cost = address.length * 3 + 14
      if (size + cost > 1400) { result.push([]); size = 0 }
      result.at(-1).push(address)
      size += cost
    }
    return result
  }

  async function search(addresses, after) {
    const terms = addresses.flatMap(a => [`from:${a}`, `to:${a}`, `cc:${a}`]).join(' ')
    const q = `{${terms}} -in:drafts after:${Math.max(0, Math.floor(after / 1000))}`
    const ids = []
    let pageToken = ''
    do {
      const page = await gmail.api(account(), `messages?${new URLSearchParams({ q, maxResults: '100', ...(pageToken ? { pageToken } : {}) })}`)
      ids.push(...(page.messages || []).map(m => String(m.id)))
      pageToken = page.nextPageToken || ''
    } while (pageToken && ids.length < MAX_PER_SEARCH)
    return ids
  }

  // Vero se dall'ultima volta è arrivata o partita qualche email
  async function hasNews() {
    if (state.historyId) {
      try {
        const query = new URLSearchParams({ startHistoryId: state.historyId, maxResults: '500' })
        for (const type of ['messageAdded', 'messageDeleted', 'labelAdded', 'labelRemoved']) query.append('historyTypes', type)
        const deleted = new Set()
        let latest = ''
        let news = false
        for (let pages = 0; pages < 20; pages++) {
          const page = await gmail.api(account(), `history?${query}`)
          latest = String(page.historyId || latest)
          for (const change of page.history || []) {
            if (change.messagesAdded?.length) news = true
            for (const { message } of change.messagesDeleted || []) deleted.add(String(message.id))
            if ([...(change.labelsAdded || []), ...(change.labelsRemoved || [])].some(l => l.labelIds?.includes('TRASH'))) trashDue = true
          }
          if (!page.nextPageToken) break
          query.set('pageToken', page.nextPageToken)
        }
        if (deleted.size) setGone(copies().filter(c => deleted.has(c.id)), 'deleted')
        if (latest) state.historyId = latest
        return news
      } catch (e) { if (!e.notFound) throw e } // troppo vecchio: si riparte da adesso
    }
    state.historyId = String((await gmail.api(account(), 'profile')).historyId || '')
    return true
  }

  const copies = () => [
    ...state.messages.map(entry => ({ id: entry.id, entry, message: true })),
    ...items().filter(i => i.status === 'sent' && i.gmailId).map(entry => ({ id: entry.gmailId, entry, message: false })),
  ]

  function setGone(list, value) {
    const changed = list.filter(c => c.entry.gone !== value && c.entry.gone !== 'deleted')
    for (const { entry } of changed) { if (value) entry.gone = value; else delete entry.gone }
    if (changed.some(c => c.message)) save()
    if (changed.some(c => !c.message)) saveItems()
  }

  async function checkTrash() {
    const trashed = new Set()
    const query = new URLSearchParams({ q: 'in:trash', includeSpamTrash: 'true', maxResults: '500' })
    for (let pages = 0; pages < 10; pages++) {
      const page = await gmail.api(account(), `messages?${query}`)
      for (const m of page.messages || []) trashed.add(String(m.id))
      if (!page.nextPageToken) break
      query.set('pageToken', page.nextPageToken)
    }
    const all = copies()
    setGone(all.filter(c => trashed.has(c.id)), 'trash')
    for (const copy of all.filter(c => c.entry.gone === 'trash' && !trashed.has(c.id))) {
      try {
        const { labelIds = [] } = await gmail.api(account(), `messages/${encodeURIComponent(copy.id)}?format=minimal`)
        if (!labelIds.includes('TRASH')) setGone([copy], '')
      } catch (e) {
        if (!e.notFound) throw e
        setGone([copy], 'deleted')
      }
    }
    trashDue = false
  }

  // ── Copia di un'email ──

  async function saveFiles(id, files, fresh) {
    const saved = []
    for (const { attachmentId, data, ...file } of files) {
      if (!fresh && file.size > MAX_OLD_FILE) { saved.push({ ...file, path: '' }); continue }
      const body = attachmentId ? (await gmail.api(account(), `messages/${id}/attachments/${attachmentId}`)).data : data
      const content = Buffer.from(String(body || ''), 'base64url')
      saved.push({ ...file, size: content.length, path: saveFile(content, file.name, file.type) })
    }
    return saved
  }

  // L'email è una di quelle scritte dal CRM (o una di cui non si sapeva se era partita)
  function linkSent(message) {
    const time = new Date(message.date).getTime()
    const item = items().find(i => ['sent', 'sending', 'uncertain'].includes(i.status) && !i.gmailId && i.subject.replace(/\s+/g, ' ').trim() === message.subject
      && message.to.some(t => t.address === lower(i.to)) && Math.abs(new Date(i.sentAt || i.lastTryAt).getTime() - time) < 10 * 60 * 1000)
    if (!item) return false
    Object.assign(item, { gmailId: message.id, threadId: message.threadId, rfcId: message.messageId })
    if (item.status === 'uncertain') { Object.assign(item, { status: 'sent', sentAt: message.date }); delete item.error }
    queue(message.id)
    saveItems()
    return true
  }

  const queue = (id) => { if (account().moveToLabel) state.toFile.push(id) }

  async function take(id, wanted, threadOwner) {
    const message = parseMessage(await gmail.api(account(), `messages/${encodeURIComponent(id)}?format=full`))
    const { labels, files, from, to, cc, ...rest } = message
    if (labels.some(l => ['DRAFT', 'SPAM', 'TRASH', 'CHAT'].includes(l))) return null
    const mine = lower(account().email)
    const out = labels.includes('SENT') || from.address === mine
    if (out && linkSent(message)) return null
    const address = [...(out ? [] : [from]), ...to, ...cc].map(a => a.address).find(a => a !== mine && wanted.has(a)) || ''
    if (!address && !threadOwner) return null
    const fresh = message.date >= state.since
    delete rest.failed
    const saved = {
      ...rest, dir: out ? 'out' : 'in', from, to: [...to, ...cc].map(a => a.address).slice(0, 20), address,
      files: await saveFiles(id, files, fresh), unread: !out && fresh && labels.includes('UNREAD'),
      ...(!address ? { customerId: String(threadOwner) } : {}),
      ...(message.failed ? { failed: message.failed } : {}),
    }
    if (fresh) queue(id)
    return saved
  }

  async function importAll(ids, wanted, { threadOwner, quiet = false } = {}) {
    const known = new Set([...state.messages.map(m => m.id), ...items().map(i => i.gmailId).filter(Boolean)])
    const todo = [...new Set(ids)].filter(id => !known.has(id) && !ignored.has(id))
    const added = []
    let problem = null // Gmail non raggiungibile: ci si ferma
    let unread = null // una singola email non letta: si continua con le altre
    const work = async () => {
      while (todo.length && !problem) {
        const id = todo.shift()
        try {
          const message = await take(id, wanted, threadOwner)
          if (message) added.push(message)
          else ignored.add(id)
        } catch (e) {
          if (e.notFound) { ignored.add(id); continue }
          if (e.transient || e.lost || e.noRead) { problem = e; continue }
          const count = (failures.get(id) || 0) + 1
          failures.set(id, count)
          // Un'email che non si riesce a leggere non deve bloccare le altre per sempre
          if (count >= 5) { ignored.add(id); console.error(`[CRM] Email saltata dopo ${count} tentativi: ${e.message}`) } else unread = e
        }
      }
    }
    await Promise.all([work(), work(), work(), work()])
    if (added.length) {
      state.messages.push(...added)
      state.messages.sort((a, b) => a.date.localeCompare(b.date))
      save()
      report(added, quiet)
    }
    if (problem || unread) throw problem || unread
  }

  function report(added, quiet) {
    for (const message of added) {
      const item = message.failed && items().find(i => i.threadId === message.threadId && lower(i.to) === message.failed && i.status === 'sent')
      if (item) onBounce(item, message)
    }
    const ownerOf = ownership(customers() || [])
    const incoming = added.filter(m => m.dir === 'in' && m.date >= state.since && !m.failed).map(message => ({ message, customerIds: ownerOf(message) }))
    if (incoming.length) onIncoming(incoming, quiet)
  }

  // Risposte arrivate da un altro indirizzo (scrivi a info@, risponde mario@): si guardano le conversazioni recenti
  async function checkThreads(wanted, now) {
    const list = customers()
    const ownerOf = ownership(list)
    const recent = new Map() // conversazione → [data, cliente]
    const note = (threadId, date, owner) => { if (threadId && owner && now - new Date(date).getTime() < THREAD_DAYS * DAY_MS && !(recent.get(threadId)?.[0] > date)) recent.set(threadId, [date, owner]) }
    for (const m of state.messages) note(m.threadId, m.date, ownerOf(m)[0])
    for (const i of items()) if (i.status === 'sent') note(i.threadId, i.sentAt, ownerOf(i)[0])
    const latest = [...recent].sort((a, b) => b[1][0].localeCompare(a[1][0])).slice(0, MAX_THREADS)
    for (const [threadId, [, owner]] of latest) {
      let thread
      try { thread = await gmail.api(account(), `threads/${encodeURIComponent(threadId)}?format=minimal`) } catch (e) { if (e.notFound) continue; throw e }
      await importAll((thread.messages || []).map(m => String(m.id)), wanted, { threadOwner: owner })
    }
  }

  // ── Modifiche in Gmail: etichetta e "già letta" (in coda: se Gmail non risponde si riprova) ──

  async function labelId() {
    if (state.labelId) return state.labelId
    const { labels = [] } = await gmail.api(account(), 'labels')
    const found = labels.find(l => String(l.name).toLowerCase() === LABEL.toLowerCase())
    state.labelId = String((found || await gmail.api(account(), 'labels', { name: LABEL, labelListVisibility: 'labelShow', messageListVisibility: 'show' })).id)
    return state.labelId
  }

  async function flush() {
    const take500 = async (key, change) => {
      while (state[key].length) {
        const ids = state[key].slice(0, 500)
        await gmail.api(account(), 'messages/batchModify', { ids, ...change })
        state[key] = state[key].slice(ids.length)
        save()
      }
    }
    if (state.toFile.length) {
      const id = await labelId()
      // Etichetta eliminata a mano in Gmail: al prossimo giro si ricrea
      try { await take500('toFile', { addLabelIds: [id], removeLabelIds: ['INBOX'] }) } catch (e) { state.labelId = ''; throw e }
    }
    await take500('toRead', { removeLabelIds: ['UNREAD'] })
  }

  // Dopo un invio: il codice vero dell'email (Gmail può cambiarlo) serve a tenere unita la conversazione
  async function completeSent(now) {
    for (const item of items()) {
      if (item.status !== 'sent' || !item.gmailId || item.rfcId || now - new Date(item.sentAt).getTime() > 2 * DAY_MS) continue
      let rfcId = item.messageId
      try {
        const { payload } = await gmail.api(account(), `messages/${encodeURIComponent(item.gmailId)}?format=metadata&metadataHeaders=Message-ID`)
        rfcId = /<[^<>\s]{3,300}>/.exec(payload?.headers?.[0]?.value || '')?.[0] || rfcId
      } catch (e) { if (!e.notFound) throw e }
      item.rfcId = rfcId
      queue(item.gmailId)
      saveItems()
      save()
    }
  }

  // ── Giro completo ──

  async function run(now, force) {
    load()
    const list = customers()
    if (!list) return
    const mailbox = lower(account().email)
    if (state.mailbox !== mailbox) {
      // Prima volta, o un'altra casella: codici ed etichette di prima non valgono più
      Object.assign(state, { mailbox, since: new Date(now).toISOString(), historyId: '', searchedAt: 0, addresses: [], labelId: '', toFile: [], toRead: [] })
      ignored.clear()
      save()
    }
    const wanted = new Set(list.flatMap(addressesOf))
    wanted.delete(mailbox) // una scheda con il proprio indirizzo tirerebbe dentro tutta la posta
    state.addresses = state.addresses.filter(a => wanted.has(a))
    const known = [...state.addresses]
    const missing = [...wanted].filter(a => !state.addresses.includes(a))
    importing = missing.length

    await completeSent(now)
    await flush()
    if (await hasNews()) { searchUntil = now + SETTLE_MS; threadsDue = true }
    if (trashDue || force) await checkTrash()
    if (force || now < searchUntil) {
      const after = (state.searchedAt || now) - OVERLAP_MS
      for (const group of chunks(force ? [...wanted] : known)) await importAll(await search(group, after), wanted)
      state.searchedAt = now
      if (threadsDue) { await checkThreads(wanted, now); threadsDue = now < searchUntil - MINUTE_MS }
      save()
    }
    await flush()

    // Posta passata degli indirizzi nuovi
    if (force) return
    const stop = Date.now() + BACKFILL_BUDGET_MS
    for (const group of chunks(missing)) {
      if (Date.now() > stop) { nextSync = 0; break }
      await importAll(await search(group, now - HISTORY_DAYS * DAY_MS), wanted, { quiet: true })
      state.addresses.push(...group)
      if (!state.searchedAt) state.searchedAt = now
      importing -= group.length
      save()
    }
    await flush()
  }

  // force: cerca subito su tutti gli indirizzi, anche se Gmail dice che non è arrivato niente
  function sync({ now = Date.now(), force = false } = {}) {
    if (!isActive()) return Promise.resolve(false)
    if (running) return force ? running.then(() => sync({ now, force })) : running
    nextSync = now + MINUTE_MS
    running = run(now, force).then(() => {
      error = ''
      // Appena arrivato qualcosa si riguarda ogni minuto (Gmail lo trova con un attimo di ritardo), altrimenti ogni quanto scelto in Casella
      if (nextSync && now >= searchUntil && !importing) nextSync = now + (account().checkEvery || 1) * MINUTE_MS
      return true
    }, (e) => {
      nextSync = now + RETRY_MS
      error = e.message
      console.error(`[CRM] Posta non aggiornata: ${e.message}`)
      onError(e)
      return false
    }).finally(() => { running = null; onChange() })
    return running
  }
  const maybeSync = (now = Date.now()) => (now >= nextSync ? sync({ now }) : Promise.resolve(false))
  const soon = () => { nextSync = 0 }

  // ── Per le schermate ──

  // Chiamata una volta per richiesta: cliente → sue email
  function byCustomer() {
    const ownerOf = ownership(customers() || [])
    const result = new Map()
    for (const message of load().messages) {
      if (message.gone) continue
      for (const id of ownerOf(message)) {
        if (result.has(id)) result.get(id).push(message)
        else result.set(id, [message])
      }
    }
    return result
  }
  const status = () => ({ active: isActive(), since: load().since, importing, error, syncing: !!running })
  const find = (id) => load().messages.find(m => m.id === id) || null

  function markRead(customerId) {
    const unread = (byCustomer().get(String(customerId)) || []).filter(m => m.unread)
    if (!unread.length) return
    for (const message of unread) { message.unread = false; if (isActive()) state.toRead.push(message.id) }
    save()
    if (isActive() && !running) flush().catch(() => {}) // resta in coda per il prossimo giro
  }

  // ── Backup: solo le email, senza la coda delle modifiche ──
  const exportMessages = () => load().messages
  function importMessages(list) {
    const known = new Set(load().messages.map(m => m.id))
    const added = (Array.isArray(list) ? list : []).filter(m => m && typeof m.id === 'string' && typeof m.date === 'string' && !known.has(m.id))
    if (!added.length) return 0
    state.messages = [...state.messages, ...added.map(m => ({ ...m, unread: false }))].sort((a, b) => a.date.localeCompare(b.date))
    save()
    return added.length
  }

  return { sync, maybeSync, soon, status, isActive, byCustomer, find, markRead, exportMessages, importMessages }
}
