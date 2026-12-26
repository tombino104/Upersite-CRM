// Testo completo di un'email (MIME): intestazioni, testo e allegati. Nessuna libreria esterna.
import crypto from 'crypto'
import { Buffer } from 'buffer'
import { ACCEPT_LABEL, ACCEPT_TOKEN, splitPhotos } from '../src/utils/mailTemplates.js'

// Mai a capo dentro un'intestazione: si potrebbero aggiungere destinatari o intestazioni di nascosto
// eslint-disable-next-line no-control-regex
const oneLine = (text) => String(text ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()

// Testo con accenti o emoji in un'intestazione (RFC 2047), spezzato senza tagliare i caratteri a metà
export function encodeHeader(text) {
  const clean = oneLine(text)
  // eslint-disable-next-line no-control-regex
  if (/^[\x00-\x7f]*$/.test(clean) && clean.length <= 60 && !clean.includes('=?')) return clean
  const words = []
  let chunk = ''
  for (const char of clean) {
    if (Buffer.byteLength(chunk + char) > 42) { words.push(chunk); chunk = '' }
    chunk += char
  }
  if (chunk) words.push(chunk)
  return words.map(w => `=?UTF-8?B?${Buffer.from(w).toString('base64')}?=`).join('\r\n ')
}

function mailbox(name, address) {
  const clean = oneLine(name)
  if (!clean) return `<${address}>`
  const encoded = encodeHeader(clean)
  return `${encoded === clean ? `"${clean.replace(/["\\]/g, '\\$&')}"` : encoded} <${address}>`
}

const base64Lines = (buf) => Buffer.from(buf).toString('base64').replace(/.{76}/g, '$&\r\n').replace(/\r\n$/, '')

function fileNameParams(name) {
  const clean = oneLine(name) || 'allegato'
  const ascii = clean.normalize('NFD').replace(/[^\x20-\x7e]/g, '').replace(/["\\]/g, '_') || 'allegato'
  const encoded = encodeURIComponent(clean).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
  return { ascii, encoded }
}

const escapeHtml = (text) => text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const textPart = (type, content) => [`Content-Type: ${type}; charset=utf-8`, 'Content-Transfer-Encoding: base64', '', base64Lines(Buffer.from(content, 'utf-8'))]

function filePart(file, cid) {
  const { ascii, encoded } = fileNameParams(file.name)
  return [
    `Content-Type: ${file.type || 'application/octet-stream'}; name="${ascii}"`,
    'Content-Transfer-Encoding: base64',
    ...(cid ? [`Content-ID: <${cid}>`] : []),
    `Content-Disposition: ${cid ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encoded}`,
    '',
    base64Lines(file.content),
  ]
}

// Più parti insieme: ognuna è un elenco di righe con le proprie intestazioni
function multipart(kind, parts) {
  const boundary = `upersite_${crypto.randomBytes(16).toString('hex')}`
  return [`Content-Type: multipart/${kind}; boundary="${boundary}"`, '', ...parts.flatMap(part => [`--${boundary}`, ...part]), `--${boundary}--`]
}

// Il pulsante apre al cliente una risposta già scritta: accept = { to, subject, body }
function acceptButton({ to, subject, body, offers = [] }) {
  if (offers.length) return `${offers.map(o => buttonLink(to, o, `Accetto ${oneLine(o.name)}`)).join(' ')}<br>${acceptHint(`Accetto l'offerta ${oneLine(offers[0].name)}`)}`
  return `${buttonLink(to, { subject, body }, ACCEPT_LABEL)}<br>${acceptHint('Accetto')}`
}

function buttonLink(to, { subject, body }, label) {
  const href = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
  return `<a href="${escapeHtml(href)}" style="display:inline-block;padding:12px 24px;border-radius:8px;background:#1f6b4f;color:#ffffff;font-weight:bold;text-decoration:none;margin:0 6px 8px 0">${escapeHtml(label)}</a>`
}

const acceptHint = (words) => `<span style="font-size:13px;color:#666666">Poi premi Invia. Se il pulsante non si apre, rispondi &laquo;${escapeHtml(words)}&raquo; a questa email.</span>`

const plainHint = ({ offers = [] }) => (offers.length
  ? `Per accettare rispondi a questa email scrivendo quale: ${offers.map(o => `«Accetto l'offerta ${oneLine(o.name)}»`).join(', ')}.`
  : 'Per accettarlo rispondi «Accetto» a questa email.')

// Versione con foto e pulsante al loro posto. Senza, l'email resta di solo testo.
function htmlBody(pieces, cids, accept) {
  const html = pieces.map(({ text, photo }) => {
    if (photo) {
      const width = photo.width > 0 ? ` width="${Math.min(Math.round(photo.width), 600)}"` : ''
      return `<img src="cid:${cids.get(photo)}" alt="${escapeHtml(oneLine(photo.name))}"${width} style="max-width:100%;height:auto;border:0">`
    }
    return escapeHtml(text).replace(/https?:\/\/[^\s<>"]*[^\s<>".,;:!?)]/g, url => `<a href="${url}">${url}</a>`).replace(/\r?\n/g, '<br>\r\n')
      .replace(ACCEPT_TOKEN, match => (accept ? acceptButton(accept) : match))
  }).join('')
  return `<!doctype html><html><body><div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5">${html}</div></body></html>`
}

// attachments: [{ name, type, content: Buffer, photo?, width? }] · photo: numero usato nel testo come [foto 1]
// references: email precedenti della conversazione, dalla più vecchia
export function buildMessage({ from, to, cc = [], subject, text, attachments = [], messageId, inReplyTo, references = [], accept, date = new Date() }) {
  const headers = [
    `From: ${mailbox(from.name, from.address)}`,
    `To: <${to}>`,
    ...(cc.length ? [`Cc: ${cc.map(a => `<${a}>`).join(',\r\n ')}`] : []),
    `Subject: ${encodeHeader(subject)}`,
    `Date: ${date.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: ${messageId}`,
    ...(inReplyTo ? [`In-Reply-To: ${oneLine(inReplyTo)}`, `References: ${[...references.filter(r => r !== inReplyTo), inReplyTo].map(oneLine).join('\r\n ')}`] : []),
    'MIME-Version: 1.0',
  ]
  const pieces = splitPhotos(text, attachments)
  const photos = [...new Set(pieces.map(p => p.photo).filter(Boolean))]
  const plain = pieces.map(p => (p.photo ? `[foto: ${oneLine(p.photo.name)}]` : p.text)).join('')
  const button = accept && plain.search(ACCEPT_TOKEN) >= 0
  let body = textPart('text/plain', plain.replace(ACCEPT_TOKEN, match => (accept ? plainHint(accept) : match)).replace(/\r?\n/g, '\r\n'))
  if (button && !photos.length) body = multipart('alternative', [body, textPart('text/html', htmlBody(pieces, null, accept))])
  if (photos.length) {
    const domain = String(from.address).split('@')[1] || 'localhost'
    const cids = new Map(photos.map(p => [p, `foto${p.photo}.${crypto.randomBytes(8).toString('hex')}@${domain}`]))
    body = multipart('related', [multipart('alternative', [body, textPart('text/html', htmlBody(pieces, cids, accept))]), ...photos.map(p => filePart(p, cids.get(p)))])
  }
  // Una foto tolta dal testo parte come allegato normale
  const files = attachments.filter(a => !photos.includes(a))
  if (files.length) body = multipart('mixed', [body, ...files.map(f => filePart(f))])
  return [...headers, ...body, ''].join('\r\n')
}

export function newMessageId(address) {
  return `<${crypto.randomUUID()}@${String(address).split('@')[1] || 'localhost'}>`
}
