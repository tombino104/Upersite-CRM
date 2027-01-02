// Server MCP (Model Context Protocol) del CRM: permette a un assistente AI (Claude e simili) di
// CONSULTARE i dati, mai di modificarli. Progettato con la sicurezza davanti:
//
// - Spento di default. Si accende dalle Impostazioni → Sicurezza, confermando con la password master.
// - Solo lettura: ogni strumento legge e basta. Non esiste nessuno strumento che scrive, cancella o invia.
// - Chiavi di accesso proprie (token), diverse dalla sessione del CRM: ognuna ha un nome, una scadenza
//   (di default 30 giorni, al massimo 365) e si revoca da sola in qualsiasi momento. Sul server si salva
//   solo l'impronta (SHA-256): il token in chiaro si vede una volta sola, alla creazione.
// - Cosa NON esce mai: la sezione Accessi (credenziali e password), i file dei clienti, le chiavi AI,
//   la password master. I dati escono solo attraverso campi scelti uno per uno (elenco bianco).
// - Richieste dal browser rifiutate (controllo Origin, contro i siti malevoli aperti nel browser),
//   limite di richieste per token e blocco temporaneo dopo troppi token errati.
// - Ogni uso finisce nel registro (visibile nelle Impostazioni e nel log del server).
//
// Protocollo: "Streamable HTTP" di MCP, solo risposte JSON, su POST /mcp.
import { isDone, isSkipped, stepsProgress } from '../src/utils/siteSteps.js'
import { cleanMap, mapProgress, toOutline } from '../src/utils/siteMap.js'
import crypto from 'crypto'
import process from 'process'
import { Buffer } from 'buffer'
import { buildDigest } from '../src/utils/dueDigest.js'
import { todayIso } from '../src/utils/subscriptions.js'

const SUPPORTED_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05']
const SERVER_INFO = { name: 'upersite-crm', version: '1.0.0' }
const MAX_BODY = 32 * 1024
const MAX_TOKENS = 10
const DEFAULT_DAYS = 30
const MAX_DAYS = 365
const RATE_PER_MIN = 60
const MAX_OUTPUT = 40000
const MAX_AUDIT = 200
const FAIL_LIMIT = 10
const FAIL_WINDOW_MS = 10 * 60 * 1000

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex')
const fail = (message, status = 400) => Object.assign(new Error(message), { status })

// ── Strumenti (tutti in sola lettura) ──

const clip = (text, n) => { const s = String(text ?? ''); return s.length > n ? `${s.slice(0, n)}…` : s }
const normalize = (text) => String(text ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

const activeCustomers = (data) => (data?.customers || []).filter(c => !c.archivedAt)

function summary(c) {
  return { id: c.id, nome: clip(c.name, 120), azienda: clip(c.company, 120), stato: c.status || '', tag: (c.tags || []).slice(0, 20), preventivo: parseFloat(c.quoteAmount) || 0 }
}

function detail(c) {
  const todo = []
  const walk = (tasks, depth = 0) => {
    for (const t of tasks || []) {
      if (todo.length >= 100) return
      todo.push({ id: t.id, testo: clip(t.text, 300), scadenza: String(t.dueDate || '').slice(0, 10) || null, completata: !!t.completed, livello: depth })
      if (Array.isArray(t.subtasks)) walk(t.subtasks, depth + 1)
    }
  }
  walk(c.todo)
  return {
    ...summary(c),
    email: clip(c.email, 200), telefono: clip(c.phone, 60), creatoIl: c.createdAt || null,
    pacchetto: c.packageType || '',
    rate: (c.installments || []).slice(0, 200).map(i => ({ id: i.id, importo: parseFloat(i.amount) || 0, scadenza: String(i.dueDate || '').slice(0, 10) || null, descrizione: clip(i.description, 200), pagata: !!i.paid })),
    abbonamenti: (c.subscriptions || []).slice(0, 50).map(s => ({ descrizione: clip(s.description, 200), importo: parseFloat(s.amount) || 0, frequenza: s.frequency, inizio: s.startDate, fine: s.endDate || null, attivo: s.active !== false })),
    attivita: todo,
    sito: siteDetail(c),
    link: (c.links || []).slice(0, 50).map(l => ({ titolo: clip(l.label || l.title, 120), url: clip(l.url, 500) })),
    note: (c.notes || []).slice(0, 50).map(n => ({ id: n.id, titolo: clip(n.title, 200), testo: clip(n.content ?? n.text, 3000) })),
  }
}

function siteDetail(c) {
  const steps = (list) => (list || []).map(s => ({ testo: clip(s.text, 500), fatto: isDone(s), ...(isSkipped(s) ? { nonServe: true } : {}), ...(s.note ? { nota: clip(s.note, 500) } : {}), ...(s.steps?.length ? { sottostep: steps(s.steps) } : {}) }))
  const checklist = Array.isArray(c.siteSteps) ? c.siteSteps : []
  const map = cleanMap(c.siteMap)
  return {
    checklist: { completata: `${stepsProgress(checklist).percent}%`, step: steps(checklist) },
    struttura: { completata: `${mapProgress(map).percent}%`, ...toOutline(map, { positions: false }) },
  }
}

const TOOLS = [
  {
    name: 'cerca_clienti',
    description: 'Cerca tra i clienti del CRM per nome, azienda, tag o stato. Senza testo elenca i primi. Sola lettura.',
    inputSchema: { type: 'object', properties: { testo: { type: 'string', maxLength: 100 }, stato: { type: 'string', maxLength: 40 }, limite: { type: 'integer', minimum: 1, maximum: 50 } }, additionalProperties: false },
    run(data, args) {
      const q = normalize(args.testo)
      const status = normalize(args.stato)
      const limit = Number.isInteger(args.limite) ? Math.min(Math.max(args.limite, 1), 50) : 20
      const found = activeCustomers(data).filter(c =>
        (!status || normalize(c.status) === status) &&
        (!q || [c.name, c.company, ...(c.tags || [])].some(v => normalize(v).includes(q))))
      return { totale: found.length, clienti: found.slice(0, limit).map(summary) }
    },
  },
  {
    name: 'dettaglio_cliente',
    description: 'Scheda di un cliente (contatti, rate, abbonamenti, attività, checklist e struttura del sito, link, note). Non include mai le credenziali (Accessi) né i file. Sola lettura.',
    inputSchema: { type: 'object', properties: { id: { type: 'string', maxLength: 100 } }, required: ['id'], additionalProperties: false },
    run(data, args) {
      const c = activeCustomers(data).find(x => x.id === args.id)
      if (!c) throw fail('Cliente non trovato')
      return detail(c)
    },
  },
  {
    name: 'scadenze',
    description: 'Attività e rate scadute o in scadenza nei prossimi giorni, per tutti i clienti. Sola lettura.',
    inputSchema: { type: 'object', properties: { giorni: { type: 'integer', minimum: 0, maximum: 90 } }, additionalProperties: false },
    run(data, args) {
      const days = Number.isInteger(args.giorni) ? Math.min(Math.max(args.giorni, 0), 90) : 7
      const digest = buildDigest(data, todayIso(), days)
      return { oggi: todayIso(), giorni: days, attivita: digest.todos.slice(0, 100), rate: digest.payments.slice(0, 100) }
    },
  },
  {
    name: 'riepilogo',
    description: 'Numeri d\'insieme: clienti per stato, totale dei preventivi, incassato e ancora da incassare. Sola lettura.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    run(data) {
      const customers = activeCustomers(data)
      const perStatus = {}
      let quoted = 0, paid = 0, due = 0, overdue = 0
      const today = todayIso()
      for (const c of customers) {
        perStatus[c.status || 'senza stato'] = (perStatus[c.status || 'senza stato'] || 0) + 1
        quoted += parseFloat(c.quoteAmount) || 0
        for (const i of c.installments || []) {
          const amount = parseFloat(i.amount) || 0
          if (i.paid) paid += amount
          else { due += amount; if (String(i.dueDate || '').slice(0, 10) && String(i.dueDate).slice(0, 10) < today) overdue += amount }
        }
      }
      const round = (n) => Math.round(n * 100) / 100
      return { clienti: customers.length, perStato: perStatus, preventiviTotali: round(quoted), incassato: round(paid), daIncassare: round(due), diCuiScaduto: round(overdue) }
    },
  },
]

const toolList = TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema, annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false } }))

// ── Server ──

// store: { read() → oggetto o null, write(oggetto) }   readData(): dati del CRM (decifrati) o null
export function createMcp({ store, readData }) {
  let state = null
  const audit = []                // registro in memoria: { at, token, tool, ok }
  const rate = new Map()          // id token → { start, count }
  const failures = new Map()      // ip → { count, since }
  let lastTouchWrite = 0

  function load() {
    if (state) return state
    let saved = null
    try { saved = store.read() } catch (e) { console.error('[CRM] Lettura del server MCP non riuscita:', e.message) }
    state = { enabled: saved?.enabled === true, tokens: Array.isArray(saved?.tokens) ? saved.tokens : [] }
    return state
  }
  const save = () => store.write(state)
  const log = (entry) => {
    audit.unshift({ at: new Date().toISOString(), ...entry })
    if (audit.length > MAX_AUDIT) audit.length = MAX_AUDIT
    console.log(`[CRM] MCP ${entry.ok ? 'ok' : 'rifiutato'}: ${entry.token || '-'} · ${entry.tool || entry.method || '-'}${entry.reason ? ` (${entry.reason})` : ''}`)
  }

  // ── Gestione (chiamata dalle Impostazioni, con la sessione del CRM) ──

  function status() {
    const s = load()
    const now = Date.now()
    return {
      enabled: s.enabled,
      tokens: s.tokens.map(t => ({ id: t.id, name: t.name, createdAt: t.createdAt, lastUsedAt: t.lastUsedAt, expiresAt: t.expiresAt, expired: new Date(t.expiresAt).getTime() < now })),
      audit: audit.slice(0, 30),
      tools: TOOLS.map(t => t.name),
    }
  }

  function setEnabled(enabled) {
    load().enabled = enabled === true
    save()
  }

  function createToken(name, days) {
    const s = load()
    const label = String(name || '').trim().slice(0, 60)
    if (label.length < 2) throw fail('Dai un nome alla chiave (almeno 2 caratteri), per riconoscerla')
    const n = Number.isInteger(days) ? days : DEFAULT_DAYS
    if (n < 1 || n > MAX_DAYS) throw fail(`La scadenza deve essere tra 1 e ${MAX_DAYS} giorni`)
    const live = s.tokens.filter(t => new Date(t.expiresAt).getTime() > Date.now())
    if (live.length >= MAX_TOKENS) throw fail('Troppe chiavi attive: revocane una')
    const token = `ucrm_${crypto.randomBytes(32).toString('base64url')}`
    // Le chiavi scadute si tolgono qui, così l'elenco non cresce all'infinito
    s.tokens = [...live, {
      id: crypto.randomBytes(6).toString('hex'), name: label, hash: sha256(token),
      createdAt: new Date().toISOString(), lastUsedAt: null, expiresAt: new Date(Date.now() + n * 86400000).toISOString(),
    }]
    save()
    return token
  }

  function revokeToken(id) {
    const s = load()
    s.tokens = s.tokens.filter(t => t.id !== id)
    rate.delete(id)
    save()
  }

  // ── Richieste MCP ──

  function send(res, status, body, headers = {}) {
    res.statusCode = status
    res.setHeader('Content-Type', 'application/json')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    for (const [k, v] of Object.entries(headers)) res.setHeader(k, v)
    res.end(body === undefined ? '' : JSON.stringify(body))
  }
  const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } })

  function clientIp(req) {
    if (process.env.CRM_TRUST_PROXY === '1') {
      const cf = req.headers['cf-connecting-ip']
      if (cf) return String(cf)
      const xff = req.headers['x-forwarded-for']
      if (xff) return String(xff).split(',')[0].trim()
    }
    return req.socket.remoteAddress || 'unknown'
  }

  function tooManyFailures(ip) {
    const f = failures.get(ip)
    if (!f) return false
    if (Date.now() - f.since > FAIL_WINDOW_MS) { failures.delete(ip); return false }
    return f.count >= FAIL_LIMIT
  }
  function noteFailure(ip) {
    const f = failures.get(ip)
    if (!f || Date.now() - f.since > FAIL_WINDOW_MS) failures.set(ip, { count: 1, since: Date.now() })
    else f.count++
    if (failures.size > 500) failures.delete(failures.keys().next().value)
  }

  // Trova la chiave dall'intestazione Authorization; null se mancante, sconosciuta o scaduta
  function authenticate(req) {
    const match = /^Bearer\s+(ucrm_[A-Za-z0-9_-]{20,100})$/.exec(String(req.headers.authorization || ''))
    if (!match) return null
    const hash = sha256(match[1])
    const entry = load().tokens.find(t => {
      const a = Buffer.from(t.hash), b = Buffer.from(hash)
      return a.length === b.length && crypto.timingSafeEqual(a, b)
    })
    return entry && new Date(entry.expiresAt).getTime() > Date.now() ? entry : null
  }

  function withinRate(id) {
    const now = Date.now()
    const r = rate.get(id)
    if (!r || now - r.start > 60000) { rate.set(id, { start: now, count: 1 }); return true }
    return ++r.count <= RATE_PER_MIN
  }

  function handleMessage(msg, token) {
    if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return rpcError(msg?.id, -32600, 'Richiesta non valida')
    const isNotification = msg.id === undefined
    if (isNotification) return null
    switch (msg.method) {
      case 'initialize': {
        const asked = msg.params?.protocolVersion
        const version = SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[0]
        return { jsonrpc: '2.0', id: msg.id, result: { protocolVersion: version, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO,
          instructions: 'CRM di sola lettura: puoi cercare clienti, leggere le schede e vedere le scadenze. Non puoi modificare nulla.' } }
      }
      case 'ping': return { jsonrpc: '2.0', id: msg.id, result: {} }
      case 'tools/list': return { jsonrpc: '2.0', id: msg.id, result: { tools: toolList } }
      case 'tools/call': {
        const tool = TOOLS.find(t => t.name === msg.params?.name)
        if (!tool) return rpcError(msg.id, -32602, 'Strumento sconosciuto')
        const args = msg.params?.arguments && typeof msg.params.arguments === 'object' && !Array.isArray(msg.params.arguments) ? msg.params.arguments : {}
        try {
          const data = readData()
          if (!data) throw fail('Nessun dato nel CRM')
          let text = JSON.stringify(tool.run(data, args), null, 1)
          if (text.length > MAX_OUTPUT) text = `${text.slice(0, MAX_OUTPUT)}\n… risposta troncata`
          log({ token: token.name, tool: tool.name, ok: true })
          return { jsonrpc: '2.0', id: msg.id, result: { content: [{ type: 'text', text }] } }
        } catch (e) {
          log({ token: token.name, tool: tool.name, ok: false, reason: e.message })
          return { jsonrpc: '2.0', id: msg.id, result: { isError: true, content: [{ type: 'text', text: e.message || 'Errore' }] } }
        }
      }
      default: return rpcError(msg.id, -32601, 'Metodo non supportato')
    }
  }

  function readBody(req) {
    return new Promise((resolve, reject) => {
      let size = 0
      const chunks = []
      // Oltre il limite si smette di accumulare (il resto si scarta) e si risponde 413 chiudendo la connessione
      req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { if (size - c.length <= MAX_BODY) reject(fail('Richiesta troppo grande', 413)) } else chunks.push(c) })
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')))
      req.on('error', reject)
    })
  }

  // Gestisce POST /mcp
  async function handle(req, res) {
    const s = load()
    // Spento (o nessuna chiave): il percorso non esiste
    if (!s.enabled || !s.tokens.length) return send(res, 404, { error: 'Non trovato' })
    // Un sito aperto nel browser non può usare il server MCP: le richieste dei client AI non hanno Origin
    if (req.headers.origin) {
      let sameHost = false
      try { sameHost = new URL(req.headers.origin).host === req.headers.host } catch { /* origine non valida */ }
      if (!sameHost) return send(res, 403, { error: 'Origine non consentita' })
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'Usa POST' }, { Allow: 'POST' })
    const ip = clientIp(req)
    if (tooManyFailures(ip)) return send(res, 429, { error: 'Troppi tentativi: riprova tra qualche minuto' }, { 'Retry-After': '600' })
    const token = authenticate(req)
    if (!token) {
      noteFailure(ip)
      log({ token: null, method: 'auth', ok: false, reason: 'chiave non valida' })
      return send(res, 401, { error: 'Chiave non valida o scaduta' }, { 'WWW-Authenticate': 'Bearer' })
    }
    if (!withinRate(token.id)) return send(res, 429, { error: 'Troppe richieste: riprova tra un minuto' }, { 'Retry-After': '60' })
    if (!/^application\/json/i.test(String(req.headers['content-type'] || ''))) return send(res, 415, { error: 'Serve application/json' })

    let message
    try { message = JSON.parse(await readBody(req)) } catch (e) {
      if (e.status) return send(res, e.status, { error: e.message }, { Connection: 'close' })
      return send(res, 400, rpcError(null, -32700, 'JSON non valido'))
    }
    // Si segna l'ultimo uso al massimo una volta al minuto (ogni segnatura è una scrittura su disco)
    if (Date.now() - lastTouchWrite > 60000) {
      lastTouchWrite = Date.now()
      token.lastUsedAt = new Date().toISOString()
      try { save() } catch { /* il registro in memoria basta */ }
    }
    const items = Array.isArray(message) ? message : [message]
    if (!items.length || items.length > 20) return send(res, 400, rpcError(null, -32600, 'Richiesta non valida'))
    const replies = items.map(m => handleMessage(m, token)).filter(Boolean)
    if (!replies.length) return send(res, 202)
    return send(res, 200, Array.isArray(message) ? replies : replies[0])
  }

  return { handle, status, setEnabled, createToken, revokeToken }
}
