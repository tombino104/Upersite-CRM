import { customerQuote } from './mailTemplates.js';
import { acceptedQuoteUpdates, chooseOffer, quoteOfFile } from './calcQuotes.js';

const refOf = (storedPath) => String(storedPath).split(/[\\/]/).pop().replace(/\.[^.]+$/, '');

export const quoteIn = (item, customer) => (customer?.files || []).find(f => f.isQuote && f.storedPath && (item.attachments || []).some(a => a.path === f.storedPath)) || null;

export const quoteToAccept = (item, customer) => quoteIn(item, customer)?.storedPath || (item.attachments || []).find(a => a.quote && a.path)?.path || customerQuote(customer)?.storedPath || '';

const quoteWithOffers = (customer, file) => { const quote = file && quoteOfFile(customer, file.id); return quote?.offers ? quote : null; };

export const isCompared = (customer, storedPath) => !!quoteWithOffers(customer, (customer?.files || []).find(f => f.storedPath === storedPath));

const HELLO = '(?:(?:ciao|salve|buongiorno|buonasera|gentile|caro|cara)(?:\\s+[a-zà-ù]+)?|ok|okay|sì|si|certo|perfetto|va bene|benissimo|d\'accordo)[\\s,]+';
const ACCEPT = new RegExp(`^(?:${HELLO})*accett(?:o|iamo)(?:\\s+(?:il|questo|il tuo|il suo|il vostro)\\s+preventivo)?(?:[\\s,]+grazie)?$`, 'i')

const OFFER = new RegExp(`^(?:${HELLO})*accett(?:o|iamo)\\s+(?:l'offerta|la proposta|l'opzione)\\s+["«]?\\s*(.+?)\\s*["»]?(?:[\\s,]+grazie)?$`, 'i')

const plainQuotes = (text) => String(text || '').replace(/’/g, '\'')
const firstLines = (text) => plainQuotes(text).split('\n').map(l => l.trim()).filter(Boolean).slice(0, 3)
const sentences = (text) => firstLines(text).flatMap(l => l.split(/[.!;]+/)).map(s => s.trim())
const sameName = (name) => plainQuotes(name).replace(/\s+/g, ' ').trim().toLowerCase()

export function acceptedOffer(text, names) {
  const known = names.map(sameName)
  for (const words of [...firstLines(text).map(l => l.replace(/[.!;\s]+$/, '')), ...sentences(text)]) {
    const said = OFFER.exec(words)?.[1]
    const index = said ? known.indexOf(sameName(said)) : -1
    if (index >= 0) return known.lastIndexOf(known[index]) === index ? index : -1
  }
  return -1
}

export function saysAccept(text) {
  return sentences(text).some(s => !/\bnon\b/i.test(s) && ACCEPT.test(s));
}

const isDocument = (file) => !file.photo && /\.(?:pdf|jpe?g|png|heic|webp|tiff?|docx?|odt|p7m|zip)$/i.test(file.name || file.path || '');

export function quoteReply(message, customer, items) {
  if (!customer || message.auto || message.failed || message.dir === 'out') return null;
  const sent = items
    .filter(i => i.status === 'sent' && String(i.customerId) === String(customer.id) && i.sentAt < message.date)
    .sort((a, b) => b.sentAt.localeCompare(a.sentAt))
    .map(i => quoteIn(i, customer)).filter(Boolean);
  const file = sent.find(f => String(message.subject || '').includes(refOf(f.storedPath))) || sent[0];
  if (!file || (file.quoteStatus || 'pending') !== 'pending') return null;
  const quote = quoteWithOffers(customer, file);
  const offers = quote ? quote.offers.map(o => o.name) : [];
  const offer = acceptedOffer(message.text, offers);
  const accepts = offer >= 0 || saysAccept(message.text);
  const hasDocument = (message.files || []).some(isDocument);
  return accepts || hasDocument ? { file, offer, offers, quoteId: quote?.id, accepts, hasDocument } : null;
}

export function signedUpdates(customer, { file, quoteId }, offer, message) {
  const choice = offer >= 0 ? chooseOffer(customer, quoteId, offer) : {};
  return {
    ...choice, ...acceptedQuoteUpdates({ ...customer, ...choice }, file.id),
    files: customer.files.map(f => (f.id === file.id ? { ...f, quoteStatus: 'accepted', acceptedAt: message.date, acceptedMail: message.id } : f)),
  };
}
