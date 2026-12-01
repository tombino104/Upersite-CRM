// Passkey (Touch ID, Face ID, Windows Hello) con lo standard WebAuthn, senza librerie esterne.
//
// Il dispositivo tiene la chiave privata; qui si salva solo quella pubblica, in crm_passkeys.json.
// Ogni passkey è legata alla password master in uso quando è stata creata: se la password cambia
// o viene reimpostata, le passkey precedenti non valgono più.
import crypto from 'crypto'
import { Buffer } from 'buffer'

const CHALLENGE_MS = 2 * 60 * 1000
const MAX_CHALLENGES = 200
const MAX_PASSKEYS = 20
const ALGORITHMS = { '-7': 'ec', '-257': 'rsa' } // ES256 e RS256

// Bit del byte "flags" di authenticatorData
const USER_PRESENT = 0x01
const USER_VERIFIED = 0x04
const HAS_CREDENTIAL = 0x40

const sha256 = (data) => crypto.createHash('sha256').update(data).digest()

function fail(message, status = 400) {
  return Object.assign(new Error(message), { status })
}

function fromBase64Url(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) throw fail('Dati della passkey non validi')
  return Buffer.from(value, 'base64url')
}

// Sito da cui arriva la richiesta: WebAuthn lega ogni passkey al suo nome host
export function siteOf(req) {
  try {
    const url = new URL(req.headers.origin)
    return { origin: url.origin, rpId: url.hostname }
  } catch {
    return null
  }
}

// store: { read(): array delle passkey salvate, write(array) }
export function createPasskeys({ store, readMasterPassword }) {
  const challenges = new Map() // challenge -> { purpose, rpId, owner, expires }

  const passwordMark = () => sha256(String(readMasterPassword() || '')).toString('base64url')

  // Solo quelle ancora valide (create con la password attuale)
  function active() {
    if (!readMasterPassword()) return []
    const mark = passwordMark()
    return store.read().filter(p => p.passwordMark === mark)
  }

  function newChallenge(purpose, rpId, owner = null) {
    const now = Date.now()
    for (const [key, c] of challenges) if (c.expires < now) challenges.delete(key)
    while (challenges.size >= MAX_CHALLENGES) challenges.delete(challenges.keys().next().value)
    const challenge = crypto.randomBytes(32).toString('base64url')
    challenges.set(challenge, { purpose, rpId, owner, expires: now + CHALLENGE_MS })
    return challenge
  }

  // Controlli comuni a registrazione e accesso. La richiesta (challenge) vale una volta sola.
  function check({ clientDataJSON, authenticatorData }, type, purpose, site, owner = null) {
    const clientBytes = fromBase64Url(clientDataJSON)
    let client
    try { client = JSON.parse(clientBytes.toString('utf-8')) } catch { throw fail('Dati della passkey non validi') }
    const pending = challenges.get(client.challenge)
    challenges.delete(client.challenge)
    if (!pending || pending.purpose !== purpose || pending.rpId !== site.rpId || pending.owner !== owner || pending.expires < Date.now()) {
      throw fail('Richiesta scaduta: riprova')
    }
    if (client.type !== type || client.origin !== site.origin || client.crossOrigin === true) throw fail('Richiesta non valida per questo sito')
    const authData = fromBase64Url(authenticatorData)
    if (authData.length < 37 || !authData.subarray(0, 32).equals(sha256(site.rpId))) throw fail('Richiesta non valida per questo sito')
    const flags = authData[32]
    if (!(flags & USER_PRESENT) || !(flags & USER_VERIFIED)) throw fail('Il dispositivo non ha verificato la tua identità')
    return { authData, flags, counter: authData.readUInt32BE(33), clientBytes }
  }

  function registrationOptions(site, owner) {
    const list = active().filter(p => p.rpId === site.rpId)
    return {
      challenge: newChallenge('register', site.rpId, owner),
      rpId: site.rpId,
      userId: sha256(`upersite-crm:${site.rpId}`).toString('base64url'),
      algorithms: Object.keys(ALGORITHMS).map(Number),
      exclude: list.map(p => p.id),
    }
  }

  function register(body, site, owner) {
    const { authData, flags, counter } = check(body, 'webauthn.create', 'register', site, owner)
    // L'identificativo dichiarato deve essere quello firmato dal dispositivo
    const id = fromBase64Url(body.id)
    const length = authData.length >= 55 ? authData.readUInt16BE(53) : 0
    if (!(flags & HAS_CREDENTIAL) || !length || !authData.subarray(55, 55 + length).equals(id)) throw fail('Dati della passkey non validi')

    const keyType = ALGORITHMS[String(body.algorithm)]
    let key
    try { key = crypto.createPublicKey({ key: fromBase64Url(body.publicKey), format: 'der', type: 'spki' }) } catch { throw fail('Chiave del dispositivo non valida') }
    if (!keyType || key.asymmetricKeyType !== keyType) throw fail('Tipo di chiave non supportato')

    // Le passkey non più valide si eliminano qui
    const list = active().filter(p => p.id !== body.id)
    if (list.length >= MAX_PASSKEYS) throw fail('Troppi dispositivi registrati: rimuovine uno')
    const entry = {
      id: body.id,
      publicKey: body.publicKey,
      algorithm: Number(body.algorithm),
      rpId: site.rpId,
      name: String(body.name || 'Dispositivo').slice(0, 60),
      counter,
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
      passwordMark: passwordMark(),
    }
    store.write([...list, entry])
    return entry
  }

  const loginOptions = (site) => ({ challenge: newChallenge('login', site.rpId), rpId: site.rpId })

  function verifyLogin(body, site) {
    const { authData, counter, clientBytes } = check(body, 'webauthn.get', 'login', site)
    const list = active()
    const entry = list.find(p => p.id === body.id && p.rpId === site.rpId)
    if (!entry) throw fail('Questa passkey non è più valida: entra con la password e riattivala dalle Impostazioni', 401)
    const key = crypto.createPublicKey({ key: fromBase64Url(entry.publicKey), format: 'der', type: 'spki' })
    const signed = Buffer.concat([authData, sha256(clientBytes)])
    if (!crypto.verify('sha256', signed, key, fromBase64Url(body.signature))) throw fail('Verifica non riuscita', 401)
    // Contatore: molti dispositivi lo lasciano a 0; se lo usano deve solo crescere
    if ((counter || entry.counter) && counter <= entry.counter) throw fail('Verifica non riuscita', 401)
    store.write(list.map(p => p === entry ? { ...p, counter, lastUsedAt: new Date().toISOString() } : p))
  }

  // Elenco per le Impostazioni, senza chiavi
  const list = () => active().map(({ id, name, rpId, createdAt, lastUsedAt }) => ({ id, name, rpId, createdAt, lastUsedAt }))

  function remove(id) {
    store.write(active().filter(p => p.id !== id))
  }

  const availableFor = (rpId) => active().some(p => p.rpId === rpId)

  return { registrationOptions, register, loginOptions, verifyLogin, list, remove, availableFor }
}
