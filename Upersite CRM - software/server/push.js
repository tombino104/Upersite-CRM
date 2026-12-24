// Notifiche push (Web Push) senza librerie esterne: cifratura RFC 8291 (aes128gcm) e identificazione
// del server VAPID (RFC 8292), solo con il modulo crypto di Node.
//
// Come funziona:
// - Il browser (con il CRM aperto da https o da localhost) si iscrive alle notifiche: il server salva
//   l'iscrizione (indirizzo del servizio push del browser + chiavi) in crm_push.json, cifrato come i dati.
// - Ogni giorno all'ora scelta il server controlla le scadenze (attività e rate) e, se ce ne sono,
//   manda un riepilogo a tutti i dispositivi iscritti. Funziona anche con il CRM chiuso.
// - Il contenuto della notifica è cifrato di punta in punta: il servizio push (Google, Apple, Mozilla,
//   Microsoft) lo trasporta ma non lo può leggere.
//
// Sicurezza: il server contatta solo gli indirizzi dei servizi push noti (non un indirizzo qualsiasi
// scelto da chi iscrive), non segue i reindirizzamenti e scarta le iscrizioni che non esistono più.
import crypto from 'crypto'
import https from 'https'
import { Buffer } from 'buffer'
import { buildDigest, digestSummary } from '../src/utils/dueDigest.js'
import { todayIso } from '../src/utils/subscriptions.js'

const MAX_SUBSCRIPTIONS = 20
const RECORD_SIZE = 4096
// Contatto del server push (obbligatorio per lo standard): l'indirizzo pubblico del progetto, nessun dato personale
const VAPID_SUBJECT = 'https://github.com/tombino104/Upersite-CRM'
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^[a-z0-9-]+\.push\.services\.mozilla\.com$/,
  /^[a-z0-9.-]+\.notify\.windows\.com$/,
  /^web\.push\.apple\.com$/,
  /^[a-z0-9.-]+\.push\.apple\.com$/,
]

const b64u = (buf) => Buffer.from(buf).toString('base64url')
const fromB64u = (text) => Buffer.from(String(text), 'base64url')

function fail(message, status = 400) {
  return Object.assign(new Error(message), { status })
}

export function isAllowedEndpoint(endpoint) {
  try {
    const url = new URL(endpoint)
    return url.protocol === 'https:' && !url.port && !url.username && PUSH_HOSTS.some(re => re.test(url.hostname)) && endpoint.length < 1000
  } catch {
    return false
  }
}

// Coppia di chiavi del server (VAPID): la pubblica va al browser, la privata resta qui
function newVapid() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  const spki = publicKey.export({ type: 'spki', format: 'der' })
  return { publicKey: b64u(spki.subarray(spki.length - 65)), privateKey: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64') }
}

export function vapidHeader(endpoint, vapid, now = Date.now()) {
  const audience = new URL(endpoint).origin
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))
  const body = b64u(JSON.stringify({ aud: audience, exp: Math.floor(now / 1000) + 12 * 3600, sub: VAPID_SUBJECT }))
  const key = crypto.createPrivateKey({ key: Buffer.from(vapid.privateKey, 'base64'), format: 'der', type: 'pkcs8' })
  const signature = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key, dsaEncoding: 'ieee-p1363' })
  return `vapid t=${head}.${body}.${b64u(signature)}, k=${vapid.publicKey}`
}

// Cifratura del messaggio per un dispositivo (RFC 8291). `fixed` serve solo ai test (chiave e salt noti).
export function encryptPayload(subscription, plaintext, fixed = {}) {
  const uaPublic = fromB64u(subscription.keys.p256dh)
  const authSecret = fromB64u(subscription.keys.auth)
  if (uaPublic.length !== 65 || uaPublic[0] !== 4 || authSecret.length !== 16) throw fail('Iscrizione non valida')

  const ecdh = crypto.createECDH('prime256v1')
  if (fixed.privateKey) ecdh.setPrivateKey(fixed.privateKey)
  else ecdh.generateKeys()
  const asPublic = ecdh.getPublicKey()
  const shared = ecdh.computeSecret(uaPublic)

  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic])
  const ikm = Buffer.from(crypto.hkdfSync('sha256', shared, authSecret, keyInfo, 32))
  const salt = fixed.salt || crypto.randomBytes(16)
  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16))
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12))

  const data = Buffer.from(plaintext)
  if (data.length > RECORD_SIZE - 17 - 1) throw fail('Messaggio troppo lungo')
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce)
  // Un solo blocco: dopo i dati c'è il byte 0x02 (ultimo blocco), senza riempimento
  const body = Buffer.concat([cipher.update(Buffer.concat([data, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()])

  const header = Buffer.alloc(21)
  salt.copy(header, 0)
  header.writeUInt32BE(RECORD_SIZE, 16)
  header[20] = asPublic.length
  return Buffer.concat([header, asPublic, body])
}

function post(endpoint, headers, body) {
  return new Promise((resolve) => {
    const req = https.request(endpoint, { method: 'POST', headers: { ...headers, 'Content-Length': body.length }, timeout: 10000 }, (res) => {
      res.resume()
      res.on('end', () => resolve({ status: res.statusCode }))
    })
    req.on('timeout', () => { req.destroy(); resolve({ status: 0 }) })
    req.on('error', () => resolve({ status: 0 }))
    req.end(body)
  })
}

// store: { read() → oggetto o null, write(oggetto) }
export function createPush({ store }) {
  let state = null

  function load() {
    if (state) return state
    let saved = null
    try { saved = store.read() } catch (e) { console.error('[CRM] Lettura delle notifiche push non riuscita:', e.message) }
    state = {
      vapid: saved?.vapid || null,
      subscriptions: Array.isArray(saved?.subscriptions) ? saved.subscriptions : [],
      hour: Number.isInteger(saved?.hour) ? saved.hour : 9,
      lastDigestDay: saved?.lastDigestDay || null,
    }
    if (!state.vapid) { state.vapid = newVapid(); save() }
    return state
  }
  const save = () => store.write(state)

  const publicKey = () => load().vapid.publicKey
  const status = () => ({ publicKey: publicKey(), count: load().subscriptions.length, hour: load().hour })

  function subscribe(subscription, userAgent = '') {
    const s = load()
    const endpoint = subscription?.endpoint
    if (!isAllowedEndpoint(endpoint)) throw fail("Questo browser usa un servizio di notifiche non supportato")
    let keys
    try {
      const p256dh = fromB64u(subscription.keys?.p256dh)
      const auth = fromB64u(subscription.keys?.auth)
      if (p256dh.length !== 65 || p256dh[0] !== 4 || auth.length !== 16) throw new Error('chiavi')
      crypto.createECDH('prime256v1').computeSecret(p256dh) // la chiave deve essere un punto valido della curva
      keys = { p256dh: b64u(p256dh), auth: b64u(auth) }
    } catch { throw fail('Iscrizione non valida') }
    const rest = s.subscriptions.filter(x => x.endpoint !== endpoint)
    if (rest.length >= MAX_SUBSCRIPTIONS) throw fail('Troppi dispositivi iscritti: rimuovine uno')
    s.subscriptions = [...rest, { endpoint, keys, createdAt: new Date().toISOString(), device: String(userAgent).slice(0, 120) }]
    save()
  }

  function unsubscribe(endpoint) {
    const s = load()
    const rest = s.subscriptions.filter(x => x.endpoint !== endpoint)
    if (rest.length !== s.subscriptions.length) { s.subscriptions = rest; save() }
  }

  function setHour(hour) {
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw fail('Ora non valida')
    load().hour = hour
    save()
  }

  // Manda a tutti i dispositivi iscritti. Quelli che il servizio dichiara scaduti (404/410) si tolgono.
  async function sendAll(message) {
    const s = load()
    const text = JSON.stringify({ title: String(message.title || 'Upersite CRM').slice(0, 80), body: String(message.body || '').slice(0, 300), tag: message.tag || 'upersite', url: message.url || '/', badge: message.badge })
    const result = { sent: 0, failed: 0, removed: 0 }
    const gone = new Set()
    await Promise.all(s.subscriptions.map(async (sub) => {
      try {
        const res = await post(sub.endpoint, {
          Authorization: vapidHeader(sub.endpoint, s.vapid),
          'Content-Encoding': 'aes128gcm',
          'Content-Type': 'application/octet-stream',
          TTL: String(12 * 3600),
          Urgency: 'normal',
        }, encryptPayload(sub, text))
        if (res.status >= 200 && res.status < 300) result.sent++
        else if (res.status === 404 || res.status === 410) { gone.add(sub.endpoint); result.removed++ }
        else result.failed++
      } catch { result.failed++ }
    }))
    if (gone.size) { s.subscriptions = s.subscriptions.filter(x => !gone.has(x.endpoint)); save() }
    return result
  }

  // Chiamata a ogni controllo del server: il riepilogo parte una sola volta al giorno, dall'ora scelta
  async function maybeSendDigest(data, now = new Date()) {
    const s = load()
    const today = todayIso(now)
    if (!s.subscriptions.length || s.lastDigestDay === today || now.getHours() < s.hour) return null
    // Si segna subito: un riavvio o un errore non devono far ripetere l'invio
    s.lastDigestDay = today
    save()
    const digest = buildDigest(data, today)
    const summary = digestSummary(digest)
    if (!summary) return null
    const first = [...digest.todos.map(t => t.text), ...digest.payments.map(p => `Rata ${p.customer}`)].filter(Boolean).slice(0, 2).join(', ')
    const result = await sendAll({ title: 'Upersite CRM · scadenze', body: first ? `${summary}\n${first}` : summary, tag: `digest-${today}` })
    console.log(`[CRM] Notifiche push: ${result.sent} inviate, ${result.failed} non riuscite, ${result.removed} rimosse`)
    return result
  }

  return { publicKey, status, subscribe, unsubscribe, setHour, sendAll, maybeSendDigest }
}
