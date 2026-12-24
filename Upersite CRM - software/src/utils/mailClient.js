// Email dal browser: parla con server/mail.js, che è l'unico a scrivere bozze, programmazione e storico.
import { useCallback, useEffect, useRef, useState } from 'react';
import { CRM_REQUEST_HEADERS } from './storage';
import { fillTemplate } from './mailTemplates';

// Qualcosa è cambiato nelle email: le altre schermate aperte si aggiornano
export const MAIL_CHANGED_EVENT = 'crm-mail-changed';
export const notifyMailChanged = () => window.dispatchEvent(new Event(MAIL_CHANGED_EVENT));

export async function mailCall(route, body, options = {}) {
    let response;
    try {
        response = await fetch(`/api/mail/${route}`, body === undefined ? undefined
            : { method: 'POST', headers: CRM_REQUEST_HEADERS, body: JSON.stringify(body), ...options });
    } catch {
        throw new Error('Il server del CRM non risponde');
    }
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(result.error || 'Operazione non riuscita'), { link: result.link });
    return result;
}

const FAST_MS = 1500; // un'email sta partendo
const SLOW_MS = 20000;

// Stato delle email (di un cliente, o di tutti senza customerId), tenuto aggiornato finché la schermata è aperta
export function useMail(customerId) {
    const [state, setState] = useState(null);
    const [error, setError] = useState('');
    const alive = useRef(true);
    const revision = useRef(''); // ultima versione ricevuta: se non è cambiato niente il server non rimanda tutto

    const load = useCallback(async (poll = false) => {
        try {
            const next = await mailCall(`state?${poll ? 'poll=1&' : ''}revision=${encodeURIComponent(revision.current)}&customer=${encodeURIComponent(customerId || '')}`);
            if (!alive.current) return;
            if (next.unchanged) setState(prev => ({ ...prev, now: next.now }));
            else { revision.current = next.revision; setState(next); }
            setError('');
        } catch (e) {
            if (alive.current) setError(e.message);
        }
    }, [customerId]);

    const busy = !!state?.items.some(i => i.status === 'sending' || (i.status === 'scheduled' && i.quick));
    useEffect(() => {
        alive.current = true;
        load();
        const onChange = () => load();
        window.addEventListener(MAIL_CHANGED_EVENT, onChange);
        return () => { alive.current = false; window.removeEventListener(MAIL_CHANGED_EVENT, onChange); };
    }, [load]);
    useEffect(() => {
        const timer = setInterval(() => { if (!document.hidden) load(true); }, busy ? FAST_MS : SLOW_MS);
        return () => clearInterval(timer);
    }, [load, busy]);

    return { state, error, reload: load };
}

// Email da leggere o che aspettano una decisione: numero sul pulsante in basso
export function useMailAttention(enabled) {
    const [count, setCount] = useState(0);
    useEffect(() => {
        if (!enabled) return undefined;
        let alive = true;
        const check = () => mailCall('attention').then(r => { if (alive) setCount(r.count || 0); }, () => {});
        check();
        const timer = setInterval(() => { if (!document.hidden) check(); }, 60000);
        window.addEventListener(MAIL_CHANGED_EVENT, check);
        return () => { alive = false; clearInterval(timer); window.removeEventListener(MAIL_CHANGED_EVENT, check); };
    }, [enabled]);
    return count;
}

// "lun 28 dic, 09:00", con l'ora del server
export function mailDate(iso, tz) {
    if (!iso) return '';
    const date = new Date(iso);
    const sameYear = date.getFullYear() === new Date().getFullYear();
    return new Intl.DateTimeFormat('it-IT', {
        timeZone: tz || undefined, weekday: 'short', day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }), hour: '2-digit', minute: '2-digit',
    }).format(date);
}

// Lo stesso per un orario scelto ("2026-12-28T09:00"): è già l'ora del server, non va convertito
export function clockLabel(clock) {
    return clock ? mailDate(`${clock}:00Z`, 'UTC') : '';
}

// Nell'elenco: "14:32" oggi, "lun 21" questa settimana, poi "12 dic"
export function shortDate(iso, tz) {
    if (!iso) return '';
    const options = { timeZone: tz || undefined };
    const day = date => new Intl.DateTimeFormat('en-CA', options).format(date);
    const date = new Date(iso);
    if (day(date) === day(new Date())) return new Intl.DateTimeFormat('it-IT', { ...options, hour: '2-digit', minute: '2-digit' }).format(date);
    const recent = Date.now() - date.getTime() < 6 * 864e5;
    return new Intl.DateTimeFormat('it-IT', { ...options, ...(recent ? { weekday: 'short', day: 'numeric' } : { day: 'numeric', month: 'short', ...(day(date).slice(0, 4) === day(new Date()).slice(0, 4) ? {} : { year: 'numeric' }) }) }).format(date);
}

export function statusText(item, tz) {
    switch (item.status) {
        case 'sent': return item.bounced ? 'Non consegnata' : `Inviata ${mailDate(item.sentAt, tz)}`;
        case 'scheduled': return item.quick ? 'Parte tra pochi secondi' : `Programmata per ${mailDate(item.sendAt, tz)}${item.stopOnReply ? ', se non risponde' : ''}`;
        case 'sending': return 'In partenza…';
        case 'held': return 'Ferma: serve la tua conferma';
        case 'failed': return 'Non inviata';
        case 'uncertain': return 'Da controllare';
        case 'stopped': return 'Fermata: il cliente ha risposto';
        case 'reply': return mailDate(item.createdAt, tz);
        default: return 'Bozza da rivedere';
    }
}

// ── Preparare un'email ──

// template: modello di partenza (facoltativo) · reply: email ricevuta a cui si risponde · previous: email a cui segue un sollecito
export function draftFrom({ customer, account, template, reply, previous }) {
    const packageId = template?.packageId || '';
    const data = { customer, packageId, signature: account.signature };
    const subject = String(reply?.subject || '').trim();
    return {
        customerId: customer.id,
        to: reply ? reply.replyTo || reply.from.address : String(customer.email || '').trim(),
        subject: reply ? (/^re\s*:/i.test(subject) ? subject : `Re: ${subject}`.trim()) : fillTemplate(template?.subject, data),
        body: fillTemplate(template?.body, data),
        attachments: template?.attachments || [], templateId: template?.id || '', templateName: template?.name || '',
        kind: template?.kind || 'other', packageId,
        ...(reply ? { replyTo: reply.id } : {}),
        ...(template?.kind === 'followup' && previous ? { afterId: previous.id, stopOnReply: true } : {}),
    };
}

// ── Foto e allegati ──

export const mailFileUrl = (file, download = false) => {
    if (String(file.path).startsWith('Preventivi/')) return `/api/quotes?path=${encodeURIComponent(file.path)}`;
    return `/api/mail/file?path=${encodeURIComponent(file.path)}&name=${encodeURIComponent(file.name)}${download ? '&download=1' : ''}`;
};
export const gmailUrl = (email, threadId) => `https://mail.google.com/mail/?authuser=${encodeURIComponent(email)}#all/${encodeURIComponent(threadId)}`;

export async function uploadMailFile(blob, name) {
    let response;
    try {
        response = await fetch('/api/mail/file', { method: 'POST', body: blob, headers: { ...CRM_REQUEST_HEADERS, 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(name) } });
    } catch { throw new Error('Il server del CRM non risponde'); }
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'Caricamento non riuscito');
    return result.path;
}

const PHOTO_SIDE = 1600;

// Le foto del telefono pesano molti MB: si riducono prima dell'invio. Le GIF restano com'erano (animazione).
export async function preparePhoto(file) {
    let image;
    try { image = await createImageBitmap(file); } catch { throw new Error(`Non riesco ad aprire «${file.name}»: usa JPG, PNG o WebP`); }
    const scale = Math.min(1, PHOTO_SIDE / Math.max(image.width, image.height));
    const small = scale === 1 && file.size < 600 * 1024 && /^image\/(jpeg|png)$/.test(file.type);
    if (file.type === 'image/gif' || small) return { blob: file, name: file.name, width: image.width };
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff'; // il JPG non ha trasparenza
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.86));
    if (!blob) throw new Error(`Non riesco a preparare «${file.name}»`);
    return { blob, name: `${file.name.replace(/\.[^.]*$/, '') || 'foto'}.jpg`, width: canvas.width };
}
