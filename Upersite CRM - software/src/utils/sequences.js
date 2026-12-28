// Sequenze di email: si scrivono una volta (Email → Sequenze, in settings.mailSequences) e si avviano sui clienti.
// { id, name, time: '09:00', stopOnReply, steps: [{ id, days, subject, body, attachments }] }
// days: giorni dopo l'email precedente (per la prima: dopo l'avvio, 0 = subito) · subject vuoto: risponde all'email precedente
// Le email vere le crea e le manda il server (server/mailSequences.js).
import { generateId } from './ids';
import { QUOTE_TEMPLATE, plainAcceptIn, asksQuote, clockAfterDays, customerQuote, fillAllButDates, fillDates, isMailAddress, missingPhotos, unfilledFields, withQuote } from './mailTemplates';

const step = (id, days, subject, body) => ({ id, days, subject, body, attachments: [] });

export const DEFAULT_SEQUENCES = [
    {
        id: 'seq-first', name: 'Primo contatto', time: '09:00', stopOnReply: true,
        steps: [
            step('first-1', 0, 'Il tuo sito: proposta [nome-pacchetto]', `Ciao [nome],

grazie per avermi scritto. Per quello che ti serve ti propongo il pacchetto [nome-pacchetto]: un sito fino a [pagine] pagine.

Per partire mi servono queste informazioni:

1. Di cosa ti occupi e a chi ti rivolgi
2. Quali pagine vorresti
3. Cosa deve fare chi visita il sito (chiamarti, scriverti, prenotare…)
4. Due o tre siti che ti piacciono

Puoi rispondermi qui, anche in modo sintetico.

A presto,
[firma]`),
            step('first-2', 3, '', `Ciao [nome],

ti scrivo per sapere se hai avuto modo di leggere la mia email. Se hai domande, rispondimi pure qui.

A presto,
[firma]`),
            step('first-3', 7, '', `Ciao [nome],

non voglio disturbarti oltre: questa è l'ultima email che ti mando su questo argomento. Se più avanti ti serve il sito, scrivimi e riprendiamo da qui.

A presto,
[firma]`),
        ],
    },
    {
        id: 'seq-send-quote', name: 'Invia preventivo', time: '09:00', stopOnReply: true,
        steps: [
            { ...step('send-quote-1', 0, QUOTE_TEMPLATE.subject, QUOTE_TEMPLATE.body), attachments: QUOTE_TEMPLATE.attachments },
            step('send-quote-2', 3, '', `Ciao [nome],

hai avuto modo di guardare il preventivo?

[accetta]

Se hai domande, rispondimi pure.

A presto,
[firma]`),
            step('send-quote-3', 7, '', `Ciao [nome],

per ora metto da parte il preventivo. Se vuoi riprenderlo basta rispondere a questa email.

A presto,
[firma]`),
        ],
    },
    {
        id: 'seq-quote', name: 'Preventivo inviato', time: '09:00', stopOnReply: true,
        steps: [
            step('quote-1', 3, 'Hai avuto modo di vedere il preventivo?', `Ciao [nome],

ti scrivo per sapere se hai visto il preventivo che ti ho mandato.

Se qualcosa non è chiaro o vuoi cambiare qualcosa, rispondimi pure qui.

A presto,
[firma]`),
            step('quote-2', 5, '', `Ciao [nome],

torno sul preventivo: se preferisci possiamo parlarne in una breve chiamata. Dimmi quando ti va bene.

A presto,
[firma]`),
            step('quote-3', 10, '', `Ciao [nome],

per ora metto da parte il preventivo. Se vuoi riprenderlo basta rispondere a questa email.

A presto,
[firma]`),
        ],
    },
    {
        id: 'seq-done', name: 'Dopo la consegna', time: '09:00', stopOnReply: false,
        steps: [
            step('done-1', 0, 'Il tuo sito è online', `Ciao [nome],

il tuo sito è online: [sito]

Dagli un'occhiata con calma e scrivimi se noti qualcosa da sistemare.

Grazie,
[firma]`),
            step('done-2', 7, '', `Ciao [nome],

è passata una settimana: va tutto bene con il sito? Se c'è qualcosa da sistemare, rispondimi qui.

A presto,
[firma]`),
            step('done-3', 14, 'Mi lasci una recensione?', `Ciao [nome],

se il lavoro ti è piaciuto, mi lasceresti una recensione? Bastano due righe.

Grazie,
[firma]`),
        ],
    },
];

export const sequencesOf = (settings) => (Array.isArray(settings?.mailSequences) ? settings.mailSequences.map(s => { const steps = plainAcceptIn(s.steps || []); return steps === s.steps ? s : { ...s, steps }; }) : DEFAULT_SEQUENCES);
export const newStep = (days) => step(generateId(), days, '', '');
export const newSequence = () => ({ id: generateId(), name: '', time: '09:00', stopOnReply: true, steps: [newStep(0)] });

// ── Testi ──

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export const waitText = (days, first) => (!days ? (first ? 'Subito' : 'Lo stesso giorno') : `Dopo ${plural(days, 'giorno', 'giorni')}`);
export function aboutSequence(sequence) {
    const days = sequence.steps.reduce((sum, s) => sum + s.days, 0);
    return `${plural(sequence.steps.length, 'email', 'email')}${days ? ` in ${plural(days, 'giorno', 'giorni')}` : ''}${sequence.stopOnReply ? ' · si ferma se risponde' : ''}`;
}

// Cosa manca alla sequenza, per qualsiasi cliente ('' = si può avviare)
export function sequenceProblem({ steps }) {
    if (!steps.length) return 'Aggiungi almeno un\'email';
    const at = steps.findIndex((s, i) => !s.body.trim() || (!i && !s.subject.trim()));
    if (at >= 0) return `${at + 1}ª email: scrivi ${steps[at].body.trim() ? 'l\'oggetto' : 'il testo'}`;
    const photo = steps.findIndex(s => missingPhotos(s.body, s.attachments).length);
    return photo >= 0 ? `${photo + 1}ª email: manca una foto` : '';
}

// ── Anteprima per un cliente ──

// Le email com'è previsto che partano: { at: orario del server ('' = subito), subject, body, attachments }
export function planFor(sequence, { customer, account, now, tz }) {
    const data = { customer, packageId: '', signature: account.signature, me: account.me };
    let day = now;
    let thread = '';
    return sequence.steps.map((s, i) => {
        const at = s.days ? clockAfterDays(day, s.days, tz, sequence.time) : '';
        if (at) day = `${at.slice(0, 10)}T12:00:00Z`;
        const fill = text => (customer ? fillDates(fillAllButDates(text, data), new Date(day)) : text);
        const own = !i || !!s.subject.trim();
        const subject = own ? fill(s.subject) : thread;
        if (own) thread = /^re\s*:/i.test(subject) ? subject : `Re: ${subject}`;
        return { id: s.id, at, subject, body: fill(s.body), attachments: customer ? withQuote(s.attachments, customer) : s.attachments || [] };
    });
}

// Perché un cliente non può riceverla ('' = a posto)
export function customerProblem(sequence, { customer, account, now, tz }) {
    if (!String(customer.email || '').trim()) return 'senza email';
    if (!isMailAddress(String(customer.email).trim())) return 'email non valida';
    const plan = planFor(sequence, { customer, account, now, tz });
    const missing = [...(sendsQuote(sequence) && !customerQuote(customer) ? ['il preventivo'] : []), ...unfilledFields(...plan.flatMap(m => [m.subject, m.body])).map(m => m.token)];
    return missing.length ? `manca ${missing.join(', ')}` : '';
}
// C'è un'email con il preventivo allegato o da accettare
export const sendsQuote = (sequence) => sequence.steps.some(asksQuote);

// ── Avviate ──

// Raggruppa le email di ogni avvio, dalla più recente.
// status: active (ne mancano) · replied (fermata dalla risposta) · done (tutte inviate) · ended (fermata da te)
export function runsOf(items) {
    const runs = new Map();
    for (const item of items) {
        if (!item.seq) continue;
        if (!runs.has(item.seq.run)) runs.set(item.seq.run, []);
        runs.get(item.seq.run).push(item);
    }
    return [...runs.entries()].map(([id, list]) => {
        const mails = list.sort((a, b) => a.seq.step - b.seq.step);
        const { name, total, id: sequenceId } = mails[0].seq;
        const sent = mails.filter(i => i.status === 'sent').length;
        const waiting = mails.filter(i => !['sent', 'stopped'].includes(i.status));
        const status = waiting.length ? 'active' : mails.some(i => i.status === 'stopped') ? 'replied' : mails.some(i => i.seq.ended) || sent < total ? 'ended' : 'done';
        return { id, name, total, sequenceId, customerId: String(mails[0].customerId), mails, sent, next: waiting[0] || null, status, startedAt: mails[0].createdAt };
    }).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}
export const nextAt = (item) => item.retryAt || item.sendAt;
export const needsYou = (item) => ['draft', 'held', 'failed', 'uncertain'].includes(item?.status);
