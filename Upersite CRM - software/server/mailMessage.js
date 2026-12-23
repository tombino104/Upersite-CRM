// Testo completo di un'email (MIME): intestazioni, testo e allegati. Nessuna libreria esterna.
import crypto from 'crypto'
import { Buffer } from 'buffer'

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

// attachments: [{ name, type, content: Buffer }]
export function buildMessage({ from, to, subject, text, attachments = [], messageId, inReplyTo, date = new Date() }) {
  const headers = [
    `From: ${mailbox(from.name, from.address)}`,
    `To: <${to}>`,
    `Subject: ${encodeHeader(subject)}`,
    `Date: ${date.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: ${messageId}`,
    ...(inReplyTo ? [`In-Reply-To: ${inReplyTo}`, `References: ${inReplyTo}`] : []),
    'MIME-Version: 1.0',
  ]
  const body = [
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    base64Lines(Buffer.from(String(text).replace(/\r?\n/g, '\r\n'), 'utf-8')),
  ]
  if (!attachments.length) return [...headers, ...body, ''].join('\r\n')

  const boundary = `upersite_${crypto.randomBytes(16).toString('hex')}`
  const parts = attachments.flatMap(file => {
    const { ascii, encoded } = fileNameParams(file.name)
    return [
      `--${boundary}`,
      `Content-Type: ${file.type || 'application/octet-stream'}; name="${ascii}"`,
      'Content-Transfer-Encoding: base64',
      `Content-Disposition: attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`,
      '',
      base64Lines(file.content),
    ]
  })
  return [
    ...headers,
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    ...body,
    ...parts,
    `--${boundary}--`,
    '',
  ].join('\r\n')
}

export function newMessageId(address) {
  return `<${crypto.randomUUID()}@${String(address).split('@')[1] || 'localhost'}>`
}
