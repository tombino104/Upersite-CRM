// Preventivi nelle email: quale è stato mandato e quando il cliente lo accetta.
// Il pulsante "Accetto il preventivo" apre al cliente una risposta già scritta: il CRM non va aperto a internet.
import path from 'path'
import { customerQuote } from '../src/utils/mailTemplates.js'

const refOf = (storedPath) => path.basename(storedPath).replace(/\.[^.]+$/, '')

// Il preventivo allegato a un'email (anche scelto a mano dai file della scheda)
export const quoteIn = (item, customer) => (customer?.files || []).find(f => f.isQuote && f.storedPath && (item.attachments || []).some(a => a.path === f.storedPath)) || null

// Quello che il cliente accetta con il pulsante: l'allegato (la scheda può non essere ancora salvata) o il suo ultimo preventivo
export const quoteToAccept = (item, customer) => quoteIn(item, customer)?.storedPath || (item.attachments || []).find(a => a.quote && a.path)?.path || customerQuote(customer)?.storedPath || ''

// La risposta che si apre premendo il pulsante. L'oggetto dice quale preventivo.
export const acceptReply = (storedPath) => ({ subject: `Accetto: ${refOf(storedPath)}`, body: 'Accetto il preventivo.' })

const HELLO = '(?:(?:ciao|salve|buongiorno|buonasera|gentile|caro|cara)(?:\\s+[a-zà-ù]+)?|ok|okay|sì|si|certo|perfetto|va bene|benissimo|d\'accordo)[\\s,]+'
const ACCEPT = new RegExp(`^(?:${HELLO})*accett(?:o|iamo)(?:\\s+(?:il|questo|il tuo|il suo|il vostro)\\s+preventivo)?(?:[\\s,]+grazie)?$`, 'i')

// Vale solo una frase intera all'inizio dell'email: "Accetto" sì, "Accetto, ma…" o "Non accetto" no
export function saysAccept(text) {
  const lines = String(text || '').replace(/’/g, '\'').split('\n').map(l => l.trim()).filter(Boolean).slice(0, 3)
  return lines.flatMap(l => l.split(/[.!;]+/)).map(s => s.trim()).some(s => !/\bnon\b/i.test(s) && ACCEPT.test(s))
}

// Il preventivo accettato con questa email: quello scritto nell'oggetto, oppure l'ultimo inviato prima della risposta
export function acceptedQuote(message, customer, items) {
  if (!customer || message.auto || !saysAccept(message.text)) return null
  const sent = items
    .filter(i => i.status === 'sent' && String(i.customerId) === String(customer.id) && i.sentAt < message.date)
    .sort((a, b) => b.sentAt.localeCompare(a.sentAt))
    .map(i => quoteIn(i, customer)).filter(Boolean)
  const file = sent.find(f => String(message.subject || '').includes(refOf(f.storedPath))) || sent[0]
  return file && (file.quoteStatus || 'pending') === 'pending' ? file : null
}
