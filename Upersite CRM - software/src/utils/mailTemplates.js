// Modelli delle email: campi [tra parentesi quadre] riempiti con i dati della scheda.
// Usato dal browser (anteprima e modifica) e dal server (controllo finale prima dell'invio).

export const MAIL_PACKAGES = {
  base: { label: 'Base', pages: 3 },
  pro: { label: 'Pro', pages: 5 },
  premium: { label: 'Premium', pages: 10 },
};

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

// L'ordine è quello dei pulsanti nell'editor dei modelli
export const MAIL_FIELDS = [
  { id: 'nome', label: 'Nome per il saluto', where: 'nella scheda cliente', value: ({ customer }) => shortName(customer) },
  { id: 'nome-completo', label: 'Nome completo', where: 'nella scheda cliente', value: ({ customer }) => customer.name },
  { id: 'azienda', label: 'Azienda', where: 'nella scheda cliente', value: ({ customer }) => customer.company },
  { id: 'mail', label: 'Email', where: 'nella scheda cliente', value: ({ customer }) => customer.email },
  { id: 'telefono', label: 'Telefono', where: 'nella scheda cliente', value: ({ customer }) => customer.phone },
  { id: 'sito', label: 'Sito', where: 'nella scheda cliente', value: ({ customer }) => customer.website },
  { id: 'nome-pacchetto', label: 'Nome del pacchetto', where: 'scegliendo il pacchetto', value: ({ packageId }) => MAIL_PACKAGES[packageId]?.label },
  { id: 'pagine', label: 'Pagine del pacchetto', where: 'scegliendo il pacchetto', value: ({ packageId }) => MAIL_PACKAGES[packageId]?.pages },
  { id: 'prezzo', label: 'Importo del preventivo', where: 'in Pagamenti (importo del preventivo)', value: ({ customer }) => euro(customer.quoteAmount) },
  { id: 'firma', label: 'La tua firma', where: 'in Email → Casella', value: ({ signature }) => signature },
];
const FIELD_BY_ID = Object.fromEntries(MAIL_FIELDS.map(f => [f.id, f]));

const TOKEN = /\[([a-zà-ù][a-zà-ù0-9 _-]{0,38})\]/gi;
const normalize = (name) => name.trim().toLowerCase().replace(/[ _]+/g, '-');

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

export function fillTemplate(text, data) {
  return String(text || '').replace(TOKEN, (match, name) => {
    const value = FIELD_BY_ID[normalize(name)]?.value(data);
    const clean = value === undefined || value === null ? '' : String(value).trim();
    return clean || match;
  });
}

// Campi rimasti da riempire: finché ce n'è uno l'email non parte
export function unfilledFields(...texts) {
  const found = new Map();
  for (const text of texts) {
    for (const [match, name] of String(text || '').matchAll(TOKEN)) {
      const id = normalize(name);
      if (/^foto-\d{1,2}$/.test(id)) continue; // le foto si controllano con missingPhotos
      if (!found.has(id)) found.set(id, { id, token: match, where: FIELD_BY_ID[id]?.where || '' });
    }
  }
  return [...found.values()];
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

export const DEFAULT_TEMPLATES = [
  brief('base', 'Per quello che ti serve ti propongo una soluzione essenziale: poche pagine chiare, con le informazioni che contano.'),
  brief('pro', 'Per quello che ti serve ti propongo una soluzione completa, con lo spazio per raccontare bene la tua attività e i tuoi servizi.'),
  brief('premium', 'Per quello che ti serve ti propongo la soluzione più ampia, con lo spazio per presentare nel dettaglio servizi, lavori e contenuti.'),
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

export const templatesOf = (settings) => (Array.isArray(settings?.mailTemplates) ? settings.mailTemplates : DEFAULT_TEMPLATES);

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
