// Email dal browser: parla con server/mail.js, che è l'unico a scrivere bozze, programmazione e storico.
import { useEffect } from 'react';
import { apiCall, useAttention, useLiveState } from './liveClient';
import { CRM_REQUEST_HEADERS } from './storage';
import { viewFiles } from './fileViewer';
import { customerQuote } from './mailTemplates';

// Qualcosa è cambiato nelle email: le altre schermate aperte si aggiornano
export const MAIL_CHANGED_EVENT = 'crm-mail-changed';
export const notifyMailChanged = () => window.dispatchEvent(new Event(MAIL_CHANGED_EVENT));

export const mailCall = (route, body, options) => apiCall(`mail/${route}`, body, options);

const EVENTS = [MAIL_CHANGED_EVENT];
const isSending = state => state.items.some(i => i.status === 'sending' || (i.status === 'scheduled' && (i.quick || Math.abs(new Date(i.sendAt) - new Date(state.now)) < 15000)));
export const useMail = customerId => useLiveState('mail', customerId, EVENTS, isSending);
// { count: da leggere o da controllare, unread, latest: l'ultima da leggere }
export const useMailAttention = enabled => useAttention('mail', enabled, EVENTS);

// ── Sequenze ──

// Quello che hai appena cambiato (cliente nuovo, preventivo nuovo) arriva al server un attimo dopo: si riprova finché c'è
export async function startSequence(sequence, customers) {
    const started = [];
    let waiting = customers;
    let skipped = [];
    for (let tries = 0; waiting.length && tries < 15; tries++) {
        if (tries) await new Promise(resolve => setTimeout(resolve, 1500));
        const result = await mailCall('sequence/start', {
            sequenceId: sequence.id, name: sequence.name, time: sequence.time, stopOnReply: sequence.stopOnReply, steps: sequence.steps,
            customerIds: waiting.map(c => c.id), quotes: Object.fromEntries(waiting.map(c => [c.id, customerQuote(c)?.storedPath || ''])),
        });
        started.push(...result.started);
        const again = result.skipped.filter(s => s.unsaved);
        skipped = [...skipped.filter(s => !s.unsaved), ...result.skipped];
        waiting = waiting.filter(c => again.some(s => String(s.customerId) === String(c.id)));
    }
    notifyMailChanged();
    return { started, skipped };
}

// Con una conversazione aperta si guarda più spesso se è arrivato qualcosa
export function useMailSync(active) {
    useEffect(() => {
        if (!active) return undefined;
        const check = () => { if (!document.hidden) mailCall('sync', {}).then(notifyMailChanged, () => {}); };
        check();
        const timer = setInterval(check, 20000);
        return () => clearInterval(timer);
    }, [active]);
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
        case 'stopped': return 'Non inviata: il cliente ha risposto';
        case 'reply': return mailDate(item.createdAt, tz);
        default: return 'Bozza da rivedere';
    }
}

// ── Foto e allegati ──

export const mailFileUrl = (file, download = false) => {
    if (String(file.path).startsWith('Preventivi/')) return `/api/quotes?path=${encodeURIComponent(file.path)}`;
    return `/api/mail/file?path=${encodeURIComponent(file.path)}&name=${encodeURIComponent(file.name)}${download ? '&download=1' : ''}`;
};
// Apre un allegato sopra al CRM; con le frecce si passa agli altri della stessa email
export function viewMailFiles(files, file) {
    const list = files.filter(f => f.path);
    viewFiles(list.map(f => ({ name: f.name, url: mailFileUrl(f), downloadUrl: mailFileUrl(f, true) })), list.indexOf(file));
}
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
