// Modelli delle email: campi [tra parentesi quadre] riempiti con i dati della scheda.
// Usato dal browser (anteprima e modifica) e dal server (controllo finale prima dell'invio).

import { preferMainFile, quoteOfFile } from './calcQuotes.js';
import { CALC_PACKAGE_NAMES } from './calcListino.js';

export const MAIL_PACKAGES = {
  base: { get label() { return CALC_PACKAGE_NAMES.base }, pages: 3 },
  pro: { get label() { return CALC_PACKAGE_NAMES.pro }, pages: 5 },
  premium: { get label() { return CALC_PACKAGE_NAMES.premium }, pages: 10 },
};

const written = (value) => String(value ?? '').trim();
export const packagesOf = (values) => Object.fromEntries(Object.entries(MAIL_PACKAGES).map(([id, p]) => {
  const own = values?.packages?.[id];
  return [id, { label: written(own?.label) || p.label, pages: written(own?.pages) || p.pages }];
}));

export const SIGN_ONE = 'Per accettare, firma il preventivo e rimandamelo rispondendo a questa email. Va bene una scansione o una foto leggibile.';
export const SIGN_THREE = 'Per accettare, segna nella scheda la proposta che preferisci, firmala e rimandamela rispondendo a questa email. Va bene una scansione o una foto leggibile.';
export const signRequest = (compared, values) => (compared ? written(values?.signThree) || SIGN_THREE : written(values?.signOne) || SIGN_ONE);

export function withMailValues(account, values) {
  if (!account || !values) return account;
  const me = account.me || {};
  return { ...account, me: { ...me, values, company: written(values.company) || me.company, phone: written(values.phone) || me.phone } };
}

export const TEMPLATE_KINDS = [
  { id: 'brief', label: 'Brief di un pacchetto' },
  { id: 'followup', label: 'Sollecito' },
  { id: 'other', label: 'Altro' },
];

const euro = (value) => {
  const n = Number(value);
  return n > 0 ? new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n) : '';
};

// Se c'è anche l'azienda, il nome è di una persona: nel saluto basta il primo
function shortName(customer) {
  const name = String(customer.name || '').trim();
  return String(customer.company || '').trim() ? name.split(/\s+/)[0] : name;
}

// Nome e cognome si distinguono solo se c'è anche l'azienda: altrimenti il nome può essere quello di un negozio
function surname(customer) {
  return String(customer.company || '').trim() ? String(customer.name || '').trim().split(/\s+/).slice(1).join(' ') : '';
}

const longDate = (date, options = { day: 'numeric', month: 'long', year: 'numeric' }) => new Intl.DateTimeFormat('it-IT', options).format(date);
// Le date si contano da `when`: oggi, o il giorno in cui parte l'email
const inDays = (when, days) => { const date = new Date(when || Date.now()); date.setDate(date.getDate() + days); return date; };
const dayName = (when, days) => longDate(inDays(when, days), { weekday: 'long', day: 'numeric', month: 'long' });

const paidTotal = (customer, paid) => (customer.installments || []).filter(i => !!i.paid === paid).reduce((sum, i) => sum + (parseFloat(i.amount) || 0), 0);
const nextInstallment = (customer) => (customer.installments || []).filter(i => !i.paid && parseFloat(i.amount) > 0)
  .sort((a, b) => String(a.dueDate || '9').localeCompare(String(b.dueDate || '9')))[0];

// Dati che si possono scrivere tra [parentesi]. L'ordine è quello dei pulsanti e dei suggerimenti.
// value riceve { customer, packageId, signature, me, when }: me sono i tuoi dati (nome mittente, Gmail, profilo)
const CARD = 'nella scheda cliente';
const PAYMENTS = 'nelle rate, in Pagamenti';
const PROFILE = 'nel tuo profilo';
export const MAIL_FIELDS = [
  { id: 'nome', group: 'Cliente', label: 'Nome per il saluto', where: CARD, value: ({ customer }) => shortName(customer) },
  { id: 'cognome', group: 'Cliente', label: 'Cognome (se c\'è anche l\'azienda)', where: CARD, value: ({ customer }) => surname(customer) },
  { id: 'nome-completo', group: 'Cliente', label: 'Nome completo', where: CARD, value: ({ customer }) => customer.name },
  { id: 'azienda', group: 'Cliente', label: 'Azienda', where: CARD, value: ({ customer }) => customer.company },
  { id: 'attivita', group: 'Cliente', label: 'Azienda, o il nome se manca', where: CARD, value: ({ customer }) => customer.company || customer.name },
  { id: 'mail', group: 'Cliente', label: 'Email', where: CARD, value: ({ customer }) => customer.email },
  { id: 'telefono', group: 'Cliente', label: 'Telefono', where: CARD, value: ({ customer }) => customer.phone },
  { id: 'indirizzo', group: 'Cliente', label: 'Indirizzo', where: CARD, value: ({ customer }) => customer.address },
  { id: 'sito', group: 'Cliente', label: 'Sito', where: CARD, value: ({ customer }) => customer.website },
  { id: 'nome-pacchetto', group: 'Lavoro', label: 'Nome del pacchetto', where: 'scegliendo il pacchetto', value: ({ packageId, customer, me }) => packagesOf(me?.values)[packageId || customer.packageType]?.label },
  { id: 'pagine', group: 'Lavoro', label: 'Pagine del pacchetto', where: 'scegliendo il pacchetto', value: ({ packageId, customer, me }) => packagesOf(me?.values)[packageId || customer.packageType]?.pages },
  { id: 'prezzo', group: 'Lavoro', label: 'Importo del preventivo', where: 'in Pagamenti (importo del preventivo)', value: ({ customer }) => euro(customer.quoteAmount) },
  { id: 'accetta', group: 'Lavoro', label: 'Come si accetta: preventivo firmato', where: 'con un preventivo nella scheda', quote: true, value: ({ customer, me }) => (customerQuote(customer) ? signRequest(!!comparedQuote(customer), me?.values) : '') },
  { id: 'confronto', group: 'Lavoro', label: 'I tre prezzi della scheda confronto', where: 'con un preventivo a tre prezzi', value: ({ customer }) => comparedPrices(customer) },
  { id: 'prossima-rata', group: 'Pagamenti', label: 'Importo della prossima rata', where: PAYMENTS, value: ({ customer }) => euro(nextInstallment(customer)?.amount) },
  { id: 'scadenza-rata', group: 'Pagamenti', label: 'Scadenza della prossima rata', where: PAYMENTS, value: ({ customer }) => { const day = nextInstallment(customer)?.dueDate; return /^\d{4}-\d{2}-\d{2}/.test(day || '') ? longDate(new Date(`${day.slice(0, 10)}T12:00`)) : ''; } },
  { id: 'gia-pagato', group: 'Pagamenti', label: 'Totale già pagato', where: PAYMENTS, value: ({ customer }) => euro(paidTotal(customer, true)) },
  { id: 'da-pagare', group: 'Pagamenti', label: 'Totale ancora da pagare', where: PAYMENTS, value: ({ customer }) => euro(paidTotal(customer, false)) },
  { id: 'oggi', group: 'Date', label: 'Data di oggi', where: '', value: ({ when }) => longDate(inDays(when, 0)) },
  { id: 'domani', group: 'Date', label: 'Domani (giorno e data)', where: '', value: ({ when }) => dayName(when, 1) },
  { id: 'tra-3-giorni', group: 'Date', label: 'Tra 3 giorni (giorno e data)', where: '', value: ({ when }) => dayName(when, 3) },
  { id: 'tra-una-settimana', group: 'Date', label: 'Tra una settimana (giorno e data)', where: '', value: ({ when }) => dayName(when, 7) },
  { id: 'mese', group: 'Date', label: 'Mese in corso', where: '', value: ({ when }) => longDate(inDays(when, 0), { month: 'long' }) },
  { id: 'firma', group: 'Tu', label: 'La tua firma', where: 'in Email → Casella', value: ({ signature }) => signature },
  { id: 'mio-nome', group: 'Tu', label: 'Il tuo nome', where: 'in Email → Casella', value: ({ me }) => me?.name },
  { id: 'mia-azienda', group: 'Tu', label: 'La tua azienda', where: PROFILE, value: ({ me }) => me?.company },
  { id: 'mio-telefono', group: 'Tu', label: 'Il tuo telefono', where: PROFILE, value: ({ me }) => me?.phone },
  { id: 'mia-mail', group: 'Tu', label: 'La tua email', where: 'collegando Gmail', value: ({ me }) => me?.email },
];
const FIELD_BY_ID = Object.fromEntries(MAIL_FIELDS.map(f => [f.id, f]));

const TOKEN = /\[([a-zà-ù][a-zà-ù0-9 _-]{0,38})\]/gi;
// "Già pagato", "gia_pagato" e "gia-pagato" sono lo stesso campo
const normalize = (name) => name.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[ _]+/g, '-');

// Foto dentro il testo: [foto 1] indica l'allegato con `photo: 1`
export const photoToken = (n) => `[foto ${n}]`;
const PHOTO = /\[foto (\d{1,2})\]/gi;

// Testo diviso in pezzi: { text } oppure { photo: file }. Un numero senza la sua foto resta testo.
export function splitPhotos(text, files) {
  const pieces = [];
  let last = 0;
  for (const match of String(text || '').matchAll(PHOTO)) {
    const photo = (files || []).find(f => f.photo === Number(match[1]));
    if (!photo) continue;
    if (match.index > last) pieces.push({ text: text.slice(last, match.index) });
    pieces.push({ photo });
    last = match.index + match[0].length;
  }
  if (last < String(text || '').length) pieces.push({ text: text.slice(last) });
  return pieces;
}

// Numeri scritti nel testo ma senza foto: da sistemare prima dell'invio
export function missingPhotos(text, files) {
  return [...new Set([...String(text || '').matchAll(PHOTO)].filter(m => !(files || []).some(f => f.photo === Number(m[1]))).map(m => m[0]))];
}

// ── Preventivo allegato ──
// Nei modelli e nelle sequenze è un posto da riempire: { quote: true, name, path: '' }. Diventa il file del cliente a cui si scrive.
export const QUOTE_SLOT = { quote: true, name: 'Preventivo del cliente', path: '' };
export const needsQuote = (attachments) => (attachments || []).some(a => a.quote && !a.path);

export function customerQuote(customer) {
  const quotes = (customer?.files || []).filter(f => f.isQuote && f.storedPath && f.quoteStatus !== 'rejected');
  const pdfs = quotes.filter(f => /\.pdf$/i.test(f.storedPath));
  const files = pdfs.length ? pdfs : quotes;
  return preferMainFile(customer, files, files.reduce((last, f) => (!last || String(f.uploadedAt || '') >= String(last.uploadedAt || '') ? f : last), null));
}

export function comparedQuote(customer) {
  const file = customerQuote(customer);
  const quote = file && quoteOfFile(customer, file.id);
  return quote?.offers ? quote : null;
}

function comparedPrices(customer) {
  return (comparedQuote(customer)?.offers || []).map(o => `${o.name}: ${euro(o.quote?.totals?.total)}${o.quote?.totals?.vat > 0 ? ' IVA inclusa' : ''}`).join('\n');
}

export const onlyQuoteFile = (customer, fileId) => (
  (customer.files || []).some(f => f.id === fileId) ? { ...customer, files: customer.files.filter(f => !f.isQuote || f.id === fileId) } : customer
);

export const ACCEPT_TOKEN = /\[accetta\]/gi;
const OLD_ACCEPT = [
  /(?:Se va bene così, puoi accettarlo da qui|Per scegliere premi quella che preferisci):\s*\[accetta\]/gi,
  /^.*(?:clicc|prem[ei]|puls|botton).*\[accetta\].*$/gim,
  /^.*\[accetta\].*(?:clicc|prem[ei]|puls|botton).*$/gim,
];
export const plainAccept = (text) => OLD_ACCEPT.reduce((found, old) => found.replace(old, '[accetta]'), String(text || ''));
const hasAccept = (text) => /\[accetta\]/i.test(text || '');
// Email che ha senso solo se il cliente ha un preventivo: lo allega, o chiede di accettarlo
export const asksQuote = (mail) => needsQuote(mail?.attachments) || hasAccept(mail?.body);

export const MAIL_FILE_TYPES = '.pdf,.docx,.xlsx,.pptx,.odt,.ods,.txt,.csv,.zip,.jpg,.jpeg,.png,.gif,.webp,.heic,.svg,.mp4';

export function withCurrentDoc(file, docs) {
  const doc = file?.doc && Array.isArray(docs) ? docs.find(d => d.id === file.doc) : null;
  return doc ? { ...file, name: doc.name, path: doc.path } : file;
}

export function withQuote(attachments, customer) {
  const file = needsQuote(attachments) ? customerQuote(customer) : null;
  if (!file) return attachments || [];
  return attachments.filter(a => a.path !== file.storedPath).map(a => (a.quote && !a.path ? { quote: true, name: file.name, path: file.storedPath } : a));
}

export const quoteDocs = (docs) => (Array.isArray(docs) ? docs : []).filter(d => d.inPackage && d.path);

export const carriesQuote = (attachments, customer) => (attachments || []).some(a => a.quote || (!!a.path && (customer?.files || []).some(f => f.isQuote && f.storedPath === a.path)));

export function withQuoteDocs(attachments, docs, customer) {
  const list = attachments || [];
  if (!carriesQuote(list, customer)) return list;
  return [...list, ...quoteDocs(docs).filter(d => !list.some(a => a.doc === d.id || a.path === d.path)).map(d => ({ name: d.name, path: d.path, doc: d.id }))];
}

const valueOfField = (field, data) => {
  const value = field?.value({ ...data, customer: data?.customer || {} });
  return value === undefined || value === null ? '' : String(value).trim();
};
export const fieldValue = (field, data) => valueOfField(field, data);

// Mette i dati al posto dei campi. Quelli che mancano restano scritti, così si vede cosa completare.
export const fillTemplate = (text, data) => plainAccept(text).replace(TOKEN, (match, name) => valueOfField(FIELD_BY_ID[normalize(name)], data) || match);

// Email delle sequenze: i dati del cliente si mettono all'avvio, [oggi], [domani]… solo quando l'email parte
const isDate = (name) => FIELD_BY_ID[normalize(name)]?.group === 'Date';
export const fillAllButDates = (text, data) => plainAccept(text).replace(TOKEN, (match, name) => (isDate(name) ? match : valueOfField(FIELD_BY_ID[normalize(name)], data) || match));
export const fillDates = (text, when) => String(text || '').replace(TOKEN, (match, name) => (isDate(name) ? valueOfField(FIELD_BY_ID[normalize(name)], { when }) : match));

// Testo diviso per colorarlo: { text }, { text, field: true, known } e, se richiesto, { mark: true } in una posizione
export function splitFields(text, markAt = -1) {
  const pieces = [];
  const source = String(text || '');
  const add = (from, to, extra) => {
    if (!extra && markAt >= from && markAt < to) { add(from, markAt); pieces.push({ mark: true }); add(markAt, to, {}); return; }
    if (to > from) pieces.push({ text: source.slice(from, to), ...extra });
  };
  let last = 0;
  for (const match of source.matchAll(TOKEN)) {
    const id = normalize(match[1]);
    add(last, match.index);
    if (match.index === markAt) pieces.push({ mark: true });
    add(match.index, match.index + match[0].length, { field: true, known: !!FIELD_BY_ID[id] || /^foto-\d{1,2}$/.test(id) });
    last = match.index + match[0].length;
  }
  add(last, source.length);
  return pieces;
}

// Campi rimasti da riempire: finché ce n'è uno l'email non parte
export function unfilledFields(...texts) {
  const found = new Map();
  for (const text of texts) {
    for (const [match, name] of String(text || '').matchAll(TOKEN)) {
      const id = normalize(name);
      if (/^foto-\d{1,2}$/.test(id) || FIELD_BY_ID[id]?.quote) continue; // le foto si controllano con missingPhotos
      if (!found.has(id)) found.set(id, { id, token: match, where: FIELD_BY_ID[id]?.where || '' });
    }
  }
  return [...found.values()];
}

export const MAX_CC = 10;

export function mailAddresses(text) {
  const found = String(text || '').replace(/[^,;\n<]*<([^<>]*)>/g, ' $1 ').split(/[\s,;]+/).filter(Boolean);
  return found.filter((a, i) => found.findIndex(b => b.toLowerCase() === a.toLowerCase()) === i);
}

// Un solo indirizzo, senza nomi né virgole (niente destinatari aggiunti di nascosto)
export function isMailAddress(value) {
  return typeof value === 'string' && value.length <= 254
    && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(value);
}

// Bozze di partenza: dicono solo cose vere per tutti (numero di pagine del pacchetto), niente prezzi né promesse
const brief = (id, intro) => ({
  id: `brief-${id}`, name: `Brief ${MAIL_PACKAGES[id].label}`, kind: 'brief', packageId: id,
  subject: 'Il tuo sito: proposta [nome-pacchetto]',
  body: `Ciao [nome],

grazie per avermi scritto. ${intro}

Il pacchetto [nome-pacchetto] comprende un sito fino a [pagine] pagine. Per partire mi servono queste informazioni:

1. Di cosa ti occupi e a chi ti rivolgi
2. Quali pagine vorresti
3. Cosa deve fare chi visita il sito (chiamarti, scriverti, prenotare…)
4. Due o tre siti che ti piacciono
5. Logo, testi e foto che hai già

Puoi rispondermi qui, anche in modo sintetico. Se preferisci ne parliamo in una breve chiamata.

A presto,
[firma]`,
  attachments: [],
});

export const QUOTE_TEMPLATE = {
  id: 'quote', name: 'Preventivo', kind: 'other', packageId: '',
  subject: 'Il preventivo per il tuo sito',
  body: `Ciao [nome],

ti allego il preventivo per il tuo sito.

[accetta]

Se invece qualcosa non è chiaro o vuoi cambiarlo, rispondimi pure.

A presto,
[firma]`,
  attachments: [QUOTE_SLOT],
};

export const COMPARE_TEMPLATE = {
  id: 'compare', name: 'Scheda confronto', kind: 'other', packageId: '',
  subject: 'Tre proposte per il tuo sito',
  body: `Ciao [nome],

ti allego la scheda confronto con le tre proposte per il tuo sito:

[confronto]

[accetta]

Se qualcosa non è chiaro o vuoi cambiarlo, rispondimi pure.

A presto,
[firma]`,
  attachments: [QUOTE_SLOT],
};

export const DEFAULT_TEMPLATES = [
  brief('base', 'Per quello che ti serve ti propongo una soluzione essenziale: poche pagine chiare, con le informazioni che contano.'),
  brief('pro', 'Per quello che ti serve ti propongo una soluzione completa, con lo spazio per raccontare bene la tua attività e i tuoi servizi.'),
  brief('premium', 'Per quello che ti serve ti propongo la soluzione più ampia, con lo spazio per presentare nel dettaglio servizi, lavori e contenuti.'),
  QUOTE_TEMPLATE,
  COMPARE_TEMPLATE,
  {
    id: 'followup', name: 'Sollecito', kind: 'followup', packageId: '',
    subject: 'Hai avuto modo di vedere la proposta?',
    body: `Ciao [nome],

ti scrivo per sapere se hai avuto modo di leggere la mia ultima email.

Se hai domande o vuoi cambiare qualcosa, rispondimi pure qui. Se non è il momento giusto, fammelo sapere e ci risentiamo più avanti.

A presto,
[firma]`,
    attachments: [],
  },
  {
    id: 'start', name: 'Inizio lavori', kind: 'other', packageId: '',
    subject: 'Si parte con il tuo sito',
    body: `Ciao [nome],

grazie per la fiducia: possiamo iniziare.

Quando puoi, mandami logo, testi e foto. Ti aggiorno appena c'è una prima versione da vedere.

A presto,
[firma]`,
    attachments: [],
  },
  {
    id: 'done', name: 'Lavoro consegnato', kind: 'other', packageId: '',
    subject: 'Il tuo sito è online',
    body: `Ciao [nome],

il tuo sito è online: [sito]

Dagli un'occhiata con calma e scrivimi se noti qualcosa da sistemare.

Grazie,
[firma]`,
    attachments: [],
  },
];

export function quoteTemplateFor(customer, templates) {
  if (comparedQuote(customer)) return templates.find(t => t.id === COMPARE_TEMPLATE.id) || COMPARE_TEMPLATE;
  return templates.find(t => needsQuote(t.attachments) && t.id !== COMPARE_TEMPLATE.id) || QUOTE_TEMPLATE;
}

export const SIGN_TEMPLATE = {
  id: '', name: 'Chiedi la firma', kind: 'other', packageId: '', subject: 'Il preventivo da firmare',
  body: `Ciao [nome],

grazie! Per partire mi manca solo il documento firmato.

[accetta]

A presto,
[firma]`,
  attachments: [],
};

const withPlainAccept = (entry) => { const body = plainAccept(entry.body); return body === (entry.body || '') ? entry : { ...entry, body }; };
export const plainAcceptIn = (list) => (list.some(e => withPlainAccept(e) !== e) ? list.map(withPlainAccept) : list);
export const templatesOf = (settings) => (Array.isArray(settings?.mailTemplates) ? plainAcceptIn(settings.mailTemplates) : DEFAULT_TEMPLATES);

// ── Preparare un'email ──

// template: modello di partenza (facoltativo) · reply: email ricevuta a cui si risponde · previous: email a cui segue un sollecito
export function draftFrom({ customer, account, template, reply, previous, to, docs }) {
    const packageId = template?.packageId || '';
    const data = { customer, packageId, signature: account.signature, me: account.me };
    const subject = String(reply?.subject || '').trim();
    return {
        customerId: customer.id,
        to: to || (reply ? reply.replyTo || reply.from.address : String(customer.email || '').trim()),
        cc: template?.kind === 'followup' && previous ? previous.cc || '' : '',
        subject: reply ? (/^re\s*:/i.test(subject) ? subject : `Re: ${subject}`.trim()) : fillTemplate(template?.subject, data),
        body: fillTemplate(template?.body, data),
        attachments: withQuoteDocs(withQuote(template?.attachments, customer), docs, customer), templateId: template?.id || '', templateName: template?.name || '',
        kind: template?.kind || 'other', packageId,
        ...(reply ? { replyTo: reply.id } : {}),
        ...(template?.kind === 'followup' && previous ? { afterId: previous.id, stopOnReply: true } : {}),
    };
}

// ── Date con l'ora del server ──
// Il browser può essere in un altro fuso (in viaggio): le ore mostrate e scelte sono sempre quelle del server.

// ISO → "2026-12-28T09:00" nel fuso del server
export function toServerClock(iso, tz) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: tz || undefined, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso)).map(p => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

// Giorno di partenza (ISO) + N giorni, alle ore indicate, nel fuso del server
export function clockAfterDays(iso, days, tz, time = '09:00') {
  const [y, m, d] = toServerClock(iso, tz).slice(0, 10).split('-').map(Number);
  return `${new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)}T${time}`;
}
