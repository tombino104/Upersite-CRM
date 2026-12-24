// Gmail: collegamento con l'account Google (OAuth), invio delle email e lettura della posta dei clienti.
// Nessuna libreria esterna.
//
// Il permesso chiesto (gmail.modify) permette di inviare, leggere e spostare le email, non di eliminarle per sempre.
// Google non permette di limitarlo ad alcuni mittenti: è mailInbox.js che cerca solo gli indirizzi dei clienti.
// L'app Google è quella dell'utente, creata da lui; il permesso si può togliere da Google in ogni momento.
//
// Gli errori dicono se l'email può essere partita comunque:
//   e.uncertain   la richiesta era già arrivata a Google ma non c'è una risposta chiara: non va rimandata da sola
//   e.permanent   riprovare non serve
//   e.lost        Google ha tolto il permesso: va ridato
//   e.transient   problema passeggero: riprovare più tardi
//   e.noRead      manca il permesso di leggere (collegamento fatto prima della casella di posta)
//   e.notFound    l'email o la conversazione non c'è più
//   e.link        pagina di Google dove si risolve
import crypto from 'crypto'
import { Buffer } from 'buffer'

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke'
const API_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/'
const SEND_URL = 'https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType='
const MAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.modify'
const TIMEOUT_MS = 30000
const SEND_TIMEOUT_MS = 120000 // con gli allegati ci vuole di più

// Connessione mai aperta: l'email non è partita di sicuro
const NOT_CONNECTED = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'EHOSTUNREACH', 'ENETUNREACH', 'UND_ERR_CONNECT_TIMEOUT'])

function fail(message, extra = {}) {
  return Object.assign(new Error(message), extra)
}

// Il token di identità arriva direttamente da Google in https: basta controllare che sia per questa app
function readIdentity(idToken, clientId) {
  try {
    const data = JSON.parse(Buffer.from(String(idToken).split('.')[1], 'base64url').toString('utf-8'))
    const known = data.iss === 'https://accounts.google.com' || data.iss === 'accounts.google.com'
    return known && data.aud === clientId && data.email_verified === true ? String(data.email) : ''
  } catch { return '' }
}

export function createGmail({ request = (url, options) => fetch(url, options) } = {}) {
  let access = null // { refreshToken, token, expires }: vale un'ora, resta solo in memoria

  // Pagina di Google dove l'utente dà il permesso. PKCE lega la risposta a questa richiesta.
  function authUrl({ clientId, redirectUri, state, verifier, email }) {
    const params = new URLSearchParams({
      client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: `openid email ${MAIL_SCOPE}`, state,
      code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
      access_type: 'offline', prompt: 'consent', // servono per ricevere il permesso duraturo, anche la seconda volta
      ...(email ? { login_hint: email } : {}),
    })
    return `${AUTH_URL}?${params}`
  }

  async function askToken(fields) {
    let response
    try {
      response = await request(TOKEN_URL, { method: 'POST', body: new URLSearchParams(fields), signal: AbortSignal.timeout(TIMEOUT_MS) })
    } catch { throw fail('Google non risponde: controlla la connessione del server', { transient: true }) }
    const body = await response.json().catch(() => ({}))
    if (response.ok && body.access_token) return body
    if (body.error === 'invalid_client' || body.error === 'deleted_client' || body.error === 'unauthorized_client') {
      throw fail('Google non riconosce l\'app: ID client o client secret sbagliati, oppure app eliminata', { permanent: true, lost: true })
    }
    if (body.error === 'invalid_grant') throw fail('Google ha tolto il permesso al CRM: ricollega Gmail in Email → Casella', { permanent: true, lost: true })
    if (response.status >= 500 || response.status === 429) throw fail('Google non è disponibile in questo momento', { transient: true })
    throw fail(`Google ha rifiutato la richiesta: ${String(body.error_description || body.error || response.status).slice(0, 200)}`, { permanent: true })
  }

  async function exchange({ clientId, clientSecret, code, redirectUri, verifier }) {
    let body
    try {
      body = await askToken({ grant_type: 'authorization_code', code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, code_verifier: verifier })
    } catch (e) {
      throw /tolto il permesso/.test(e.message) ? fail('Google non ha accettato la conferma: riprova') : e
    }
    const discard = (message) => { revoke(body.refresh_token || body.access_token); return fail(message) }
    if (!String(body.scope || '').split(' ').includes(MAIL_SCOPE)) throw discard('Manca il permesso per la posta: riprova e su Google lascia tutte le spunte')
    if (!body.refresh_token) throw discard('Google non ha dato un permesso duraturo: riprova')
    const email = readIdentity(body.id_token, clientId)
    if (!email) throw discard('Google non ha detto di quale account si tratta: riprova')
    access = { refreshToken: body.refresh_token, token: body.access_token, expires: Date.now() + (Number(body.expires_in) || 0) * 1000 }
    return { refreshToken: body.refresh_token, email }
  }

  async function accessToken({ clientId, clientSecret, refreshToken }) {
    if (access && access.refreshToken === refreshToken && access.expires - Date.now() > 60000) return access.token
    const body = await askToken({ grant_type: 'refresh_token', refresh_token: refreshToken, client_id: clientId, client_secret: clientSecret })
    access = { refreshToken, token: body.access_token, expires: Date.now() + (Number(body.expires_in) || 0) * 1000 }
    return access.token
  }

  // Usa il permesso senza inviare niente: così non scade per inattività, e si scopre subito se è stato tolto
  async function check(account) {
    access = null
    await accessToken(account)
  }

  // Con threadId l'email entra nella conversazione che c'è già in Gmail
  async function post(token, message, threadId) {
    const boundary = `invio_${crypto.randomBytes(16).toString('hex')}`
    const body = threadId
      ? `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ threadId })}\r\n--${boundary}\r\nContent-Type: message/rfc822\r\n\r\n${message}\r\n--${boundary}--`
      : message
    try {
      return await request(SEND_URL + (threadId ? 'multipart' : 'media'), {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': threadId ? `multipart/related; boundary="${boundary}"` : 'message/rfc822' },
        body: Buffer.from(body, 'utf-8'), signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      })
    } catch (e) {
      if (NOT_CONNECTED.has(e.cause?.code)) throw fail('Google non risponde: controlla la connessione del server')
      throw fail('Gmail non ha confermato l\'invio. Controlla in Posta inviata se è partita.', { uncertain: true })
    }
  }

  // account: { clientId, clientSecret, refreshToken } · message: testo completo dell'email
  // Restituisce { id, threadId } dell'email in Gmail
  async function send(account, message, threadId = '') {
    let response = await post(await accessToken(account), message, threadId)
    if (response.status === 401) { // permesso di un'ora scaduto prima del previsto: l'email non è partita
      access = null
      response = await post(await accessToken(account), message, threadId)
    }
    // Conversazione eliminata da Gmail: l'email non è partita, si invia da sola
    if (response.status === 404 && threadId) response = await post(await accessToken(account), message, '')
    if (response.ok) {
      const sent = await response.json().catch(() => ({})) // è partita comunque
      return { id: String(sent.id || ''), threadId: String(sent.threadId || '') }
    }
    const { error = {} } = await response.json().catch(() => ({}))
    const details = Array.isArray(error.details) ? error.details : []
    const reasons = [...(error.errors || []), ...details].map(d => d?.reason).filter(Boolean)
    const text = String(error.message || response.status).slice(0, 200)
    if (response.status >= 500) throw fail('Gmail ha avuto un problema durante l\'invio. Controlla in Posta inviata se è partita.', { uncertain: true })
    if (reasons.includes('SERVICE_DISABLED') || reasons.includes('accessNotConfigured')) {
      const page = details.map(d => d?.metadata?.activationUrl).find(u => /^https:\/\/console\.(developers|cloud)\.google\.com\//.test(u || ''))
      throw fail('La Gmail API è spenta nel tuo progetto Google: attivala, aspetta un paio di minuti e riprova', { permanent: true, link: page || 'https://console.cloud.google.com/apis/library/gmail.googleapis.com' })
    }
    if (response.status === 429 || reasons.some(r => /limit|quota/i.test(r))) throw fail('Gmail ha raggiunto il suo limite di invio')
    if (response.status === 401 || reasons.includes('insufficientPermissions') || reasons.includes('ACCESS_TOKEN_SCOPE_INSUFFICIENT')) {
      access = null
      throw fail('Google ha tolto il permesso al CRM: ricollega Gmail in Email → Casella', { permanent: true, lost: true })
    }
    throw fail(`Gmail ha rifiutato l'email: ${text}`, { permanent: true })
  }

  // Lettura e spostamento della posta: path relativo a users/me/, body = invio in JSON
  async function api(account, path, body) {
    const call = async () => {
      const token = await accessToken(account)
      try {
        return await request(API_URL + path, {
          method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
          ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
        })
      } catch { throw fail('Gmail non risponde: controlla la connessione del server', { transient: true }) }
    }
    let response = await call()
    if (response.status === 401) { access = null; response = await call() }
    if (response.ok) return response.status === 204 ? {} : response.json().catch(() => ({}))
    const { error = {} } = await response.json().catch(() => ({}))
    const reasons = [...(error.errors || []), ...(Array.isArray(error.details) ? error.details : [])].map(d => d?.reason).filter(Boolean)
    if (response.status === 401) throw fail('Google ha tolto il permesso al CRM: ricollega Gmail in Email → Casella', { lost: true })
    if (reasons.includes('insufficientPermissions') || reasons.includes('ACCESS_TOKEN_SCOPE_INSUFFICIENT')) throw fail('Manca il permesso di leggere la posta: ricollega Gmail in Email → Casella', { noRead: true })
    if (response.status === 404) throw fail('Non trovato in Gmail', { notFound: true })
    if (response.status === 429 || response.status >= 500 || reasons.some(r => /limit|quota/i.test(r))) throw fail('Gmail è occupato: riprovo tra poco', { transient: true })
    throw fail(`Gmail ha rifiutato la richiesta: ${String(error.message || response.status).slice(0, 200)}`)
  }

  // Toglie il permesso anche dal lato di Google. Se non riesce, il CRM ha comunque già dimenticato i dati.
  async function revoke(token) {
    access = null
    try {
      const response = await request(REVOKE_URL, { method: 'POST', body: new URLSearchParams({ token }), signal: AbortSignal.timeout(10000) })
      return response.ok
    } catch { return false }
  }

  return { authUrl, exchange, check, send, api, revoke }
}
