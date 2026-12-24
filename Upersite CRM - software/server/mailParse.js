// Lettura di un'email ricevuta (come la restituisce la Gmail API): mittente, testo pulito, foto e allegati.
// L'HTML diventa testo semplice: niente codice, immagini da internet o tracciamenti dentro il CRM.
// Le foto dentro il testo diventano [foto 1], [foto 2]… come nelle email scritte dal CRM.
import { Buffer } from 'buffer'
import { isMailAddress, photoToken } from '../src/utils/mailTemplates.js'

const MAX_HTML = 500000
const MAX_TEXT = 50000
const MAX_QUOTED = 20000
const QUOTE_MARK = '\uE000' // punto in cui comincia il testo citato della email precedente

// ── Intestazioni ──

function decodeBytes(buffer, charset) {
  // Se è UTF-8 valido è UTF-8, qualunque cosa dica l'intestazione
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buffer) } catch { /* altra codifica */ }
  try { return new TextDecoder(charset || 'windows-1252').decode(buffer) } catch { return new TextDecoder('windows-1252').decode(buffer) }
}

// Testo con accenti nelle intestazioni (RFC 2047): =?UTF-8?B?…?=
export function decodeWords(text) {
  return String(text || '')
    .replace(/(\?=)\s+(=\?)/g, '$1$2')
    .replace(/=\?([\w-]{1,40})\?([bq])\?([^?]{0,1000})\?=/gi, (match, charset, encoding, data) => {
      const bytes = encoding.toLowerCase() === 'b' ? Buffer.from(data, 'base64')
        : Buffer.from(data.replace(/_/g, ' ').replace(/=([0-9a-f]{2})/gi, (m, hex) => String.fromCharCode(parseInt(hex, 16))), 'latin1')
      return decodeBytes(bytes, charset)
    })
}

// "Rossi, Mario" <mario@x.it>, info@x.it → [{ name, address }]
export function parseAddresses(value) {
  const text = String(value || '').slice(0, 20000)
  const pieces = []
  let quoted = false, angle = false, start = 0
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '\\' && quoted) i++
    else if (c === '"') quoted = !quoted
    else if (!quoted && c === '<') angle = true
    else if (!quoted && c === '>') angle = false
    else if (!quoted && !angle && c === ',') { pieces.push(text.slice(start, i)); start = i + 1 }
  }
  pieces.push(text.slice(start))
  return pieces.map(piece => {
    const open = piece.lastIndexOf('<')
    const close = piece.indexOf('>', open)
    const address = (open >= 0 ? piece.slice(open + 1, close < 0 ? undefined : close) : piece).trim().toLowerCase()
    const name = open > 0 ? decodeWords(piece.slice(0, open).trim().replace(/^"|"$/g, '').replace(/\\(.)/g, '$1')).trim() : ''
    return { name: name.slice(0, 120), address }
  }).filter(a => isMailAddress(a.address))
}

// ── HTML → testo ──

const NAMED = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ', agrave: 'à', egrave: 'è', eacute: 'é', igrave: 'ì', ograve: 'ò', ugrave: 'ù',
  Agrave: 'À', Egrave: 'È', Eacute: 'É', Igrave: 'Ì', Ograve: 'Ò', Ugrave: 'Ù', euro: '€', hellip: '…', ndash: '–', mdash: '—', middot: '·', bull: '•',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', copy: '©', reg: '®', trade: '™', deg: '°', zwnj: '', zwj: '', shy: '',
}
function decodeEntities(text) {
  return text.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,8}));/gi, (match, dec, hex, name) => {
    if (name) return NAMED[name] ?? NAMED[name.toLowerCase()] ?? match
    const code = dec ? Number(dec) : parseInt(hex, 16)
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : ''
  })
}

const SKIP = new Set(['style', 'script', 'head', 'title', 'noscript', 'template'])
const LINE = new Set(['div', 'tr', 'li', 'section', 'article', 'header', 'footer', 'hr', 'dt', 'dd', 'center', 'pre'])
const PARAGRAPH = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'blockquote'])
const attribute = (tag, name) => {
  const found = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(tag)
  return found ? decodeEntities(found[1] ?? found[2] ?? found[3] ?? '') : ''
}
// Come i vari programmi di posta segnano l'inizio della email precedente
const isQuoteStart = (name, tag) => (name === 'blockquote' && /\stype\s*=\s*"?cite/i.test(tag))
  || (name === 'div' && /(?:class|id)\s*=\s*["']?[^"'>]*(?:gmail_quote|yahoo_quoted|moz-cite-prefix|divRplyFwdMsg|appendonsend|protonmail_quote)/i.test(tag))

// onImage(cid): testo da mettere al posto di un'immagine allegata
export function htmlToText(source, onImage = () => '') {
  const html = String(source || '').slice(0, MAX_HTML)
  const lower = html.replace(/[A-Z]+/g, m => m.toLowerCase()) // stessa lunghezza: gli indici restano validi
  // Il testo si accumula a pezzi: con email enormi unire ogni volta la stringa sarebbe lentissimo
  const out = []
  let tail = '' // ultimi due caratteri scritti
  let space = false // spazio in attesa: si scrive solo se dopo arriva altro testo
  let quoted = false
  let links = [] // <a> aperti: { href, from }
  const push = (text) => { if (text) { out.push(text); tail = (tail + text).slice(-2) } }
  const newline = (count) => {
    space = false
    if (!out.length) return
    const have = tail.endsWith('\n\n') ? 2 : tail.endsWith('\n') ? 1 : 0
    push('\n'.repeat(Math.max(0, count - have)))
  }
  const add = (raw) => {
    const text = decodeEntities(raw).replace(/[\s\u00a0\u200b\ufeff]+/g, ' ')
    const core = text.trim()
    if (core) {
      if ((space || text[0] === ' ') && out.length && !/[\s\uE000]$/.test(tail)) push(' ')
      push(core)
      space = false
    }
    if (text.endsWith(' ')) space = true
  }
  let i = 0
  while (i < html.length) {
    const open = html.indexOf('<', i)
    if (open < 0) { add(html.slice(i)); break }
    if (open > i) add(html.slice(i, open))
    if (html.startsWith('<!--', open)) {
      const end = html.indexOf('-->', open + 4)
      if (end < 0) break
      i = end + 3
      continue
    }
    if (!/[a-z/!?]/i.test(html[open + 1] || '')) { add('<'); i = open + 1; continue }
    const end = html.indexOf('>', open)
    if (end < 0) break
    const tag = html.slice(open, Math.min(end + 1, open + 4000))
    const [, closing, name = ''] = /^<(\/?)([a-z][a-z0-9]*)/.exec(lower.slice(open, open + 40)) || []
    i = end + 1
    if (SKIP.has(name) && !closing) {
      const stop = lower.indexOf(`</${name}`, i)
      if (stop < 0) break
      i = stop
      continue
    }
    if (!closing && !quoted && isQuoteStart(name, tag)) { newline(1); push(QUOTE_MARK); quoted = true }
    if (name === 'br') { space = false; push('\n') }
    else if (PARAGRAPH.has(name)) newline(2)
    else if (LINE.has(name)) { newline(1); if (name === 'li' && !closing) push('• ') }
    else if ((name === 'td' || name === 'th') && closing) space = true
    else if (name === 'img') {
      const src = attribute(tag, 'src')
      if (/^cid:/i.test(src)) { const token = onImage(src.slice(4).trim()); if (token) add(token) }
    } else if (name === 'a' && !closing) links.push({ href: attribute(tag, 'href'), from: out.length })
    else if (name === 'a' && links.length) {
      const { href, from } = links.pop()
      const label = out.slice(from).join('').trim()
      const plain = (s) => s.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '').toLowerCase()
      if (label && /^https?:\/\/\S+$/i.test(href) && href.length <= 2000 && plain(href) !== plain(label)) push(` ${href}`)
    }
    if (links.length > 50) links = []
  }
  return out.join('')
}

// ── Testo nuovo e testo citato ──

const WROTE = /^[>\s]*(?:il|on|le|el|am)\s.{4,240}(?:ha scritto|wrote|a écrit|escribió|schrieb)\s?.{0,120}:\s*$/i
const DIVIDER = /^[>\s]*-{2,}\s*(?:messaggio originale|original message|messaggio inoltrato|forwarded message|ursprüngliche nachricht|message d'origine)/i
function quoteLine(lines) {
  // Righe finali tutte citate con ">"
  let tail = lines.length
  while (tail > 0 && (!lines[tail - 1].trim() || lines[tail - 1].trim().startsWith('>'))) tail--
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line) continue
    if (line.length < 400 && (WROTE.test(line) || DIVIDER.test(line))) return i
    if (line.length < 200 && /^(?:il|on)\s/i.test(line) && WROTE.test(`${line} ${(lines[i + 1] || '').trim()}`.slice(0, 500))) return i
    if (/^\*?(?:da|from|von|de)\s?:\*?\s/i.test(line)) {
      const next = lines.slice(i + 1, i + 7).join('\n')
      if (/^\*?(?:inviato|data|sent|date|gesendet|envoyé)\s?:/im.test(next) && /^\*?(?:oggetto|subject|betreff|objet)\s?:/im.test(next)) return i
    }
    if (i >= tail) return i
  }
  return -1
}

const tidy = (text) => text.split('\n').map(l => l.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim()

export function splitQuoted(raw) {
  const text = String(raw || '').replace(/\r\n?/g, '\n')
  let cut = text.indexOf(QUOTE_MARK)
  const lines = (cut < 0 ? text : text.slice(0, cut)).split('\n')
  const at = quoteLine(lines)
  if (at >= 0) cut = lines.slice(0, at).join('\n').length
  const clean = (part) => tidy(part.replaceAll(QUOTE_MARK, ''))
  const fresh = cut < 0 ? clean(text) : clean(text.slice(0, cut))
  // Solo testo citato (es. un inoltro senza commento): si mostra tutto
  if (cut < 0 || !fresh) return { text: clean(text).slice(0, MAX_TEXT), quoted: '' }
  return { text: fresh.slice(0, MAX_TEXT), quoted: clean(text.slice(cut)).slice(0, MAX_QUOTED) }
}

// ── Email completa ──

const headerOf = (part, name) => (part?.headers || []).find(h => String(h.name).toLowerCase() === name)?.value || ''

// raw: risposta di users.messages.get (format=full)
// files: [{ name, type, size, attachmentId, data, photo? }] con `photo` = numero nel testo
export function parseMessage(raw) {
  const root = raw.payload || {}
  const files = []
  let photos = 0
  const fileOf = new Map() // parte → file
  const byCid = new Map()
  const collect = (part, depth = 0) => {
    if (depth > 20) return
    const type = String(part.mimeType || '').toLowerCase()
    const isText = (type === 'text/plain' || type === 'text/html') && !part.filename
    if (!isText && !type.startsWith('multipart/') && (part.body?.attachmentId || part.body?.data)) {
      const cid = headerOf(part, 'content-id').trim().replace(/^<|>$/g, '')
      const image = type.startsWith('image/')
      const file = {
        name: decodeWords(part.filename).replace(/[\\/\r\n]+/g, '_').slice(0, 200) || (image ? 'foto' : 'allegato'),
        type, size: Number(part.body.size) || 0, attachmentId: part.body.attachmentId || '', data: part.body.data || '',
      }
      files.push(file)
      fileOf.set(part, file)
      if (cid && image) byCid.set(cid, file)
    }
    for (const child of part.parts || []) collect(child, depth + 1)
  }
  collect(root)

  const asPhoto = (file) => {
    if (!file.photo) { photos += 1; file.photo = photos }
    return photoToken(file.photo)
  }
  const bodyText = (part) => {
    const charset = /charset\s*=\s*"?([\w-]+)/i.exec(headerOf(part, 'content-type'))?.[1]
    return decodeBytes(Buffer.from(part.body?.data || '', 'base64url'), charset)
  }
  const render = (part, depth = 0) => {
    if (depth > 20) return ''
    const type = String(part.mimeType || '').toLowerCase()
    const children = part.parts || []
    if (type === 'multipart/alternative') {
      // Dall'ultima versione (la più ricca) alla prima: si tiene la prima che contiene qualcosa
      for (const child of [...children].reverse()) {
        const text = render(child, depth + 1)
        if (text.replaceAll(QUOTE_MARK, '').trim()) return text
      }
      return ''
    }
    if (type.startsWith('multipart/')) return children.map(c => render(c, depth + 1)).filter(Boolean).join('\n')
    const file = fileOf.get(part)
    if (file) {
      // Foto messa tra i testi senza riferimento (Mail di Apple)
      const loose = file.type.startsWith('image/') && !file.photo && /^\s*inline/i.test(headerOf(part, 'content-disposition'))
      return loose ? `\n${asPhoto(file)}\n` : ''
    }
    if (type === 'text/html') return htmlToText(bodyText(part), cid => (byCid.has(cid) ? asPhoto(byCid.get(cid)) : ''))
    if (type === 'text/plain') return bodyText(part)
    return ''
  }
  const { text, quoted } = splitQuoted(render(root))

  const [from = { name: '', address: '' }] = parseAddresses(headerOf(root, 'from'))
  const [replyTo] = parseAddresses(headerOf(root, 'reply-to'))
  const ids = (value) => String(value || '').match(/<[^<>\s]{3,300}>/g) || []
  const precedence = headerOf(root, 'precedence').trim().toLowerCase()
  const submitted = headerOf(root, 'auto-submitted').trim().toLowerCase()
  return {
    id: String(raw.id), threadId: String(raw.threadId || ''), labels: raw.labelIds || [],
    from, replyTo: replyTo && replyTo.address !== from.address ? replyTo.address : '',
    to: parseAddresses(headerOf(root, 'to')), cc: parseAddresses(headerOf(root, 'cc')),
    subject: decodeWords(headerOf(root, 'subject')).replace(/\s+/g, ' ').trim().slice(0, 300),
    date: new Date(Number(raw.internalDate) || Date.now()).toISOString(),
    messageId: ids(headerOf(root, 'message-id'))[0] || '',
    references: ids(headerOf(root, 'references')).slice(-20),
    // Risposta automatica (ferie, ricevute): non è il cliente che risponde
    auto: (!!submitted && submitted !== 'no') || !!headerOf(root, 'x-autoreply') || !!headerOf(root, 'x-autorespond') || ['auto_reply', 'bulk', 'junk'].includes(precedence),
    failed: headerOf(root, 'x-failed-recipients').trim().toLowerCase().slice(0, 254), // avviso di mancata consegna
    text, quoted, files,
  }
}
