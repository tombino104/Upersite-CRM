// Numero delle email da leggere (pulsante, titolo della pagina, icona dell'app) e avviso quando ne arriva una.
// Con il CRM chiuso ci pensano le notifiche push (server/push.js e public/sw.js).
import { useCallback, useEffect, useRef, useState } from 'react';
import { useMailAttention } from './mailClient';
import { isSubscribedHere } from './push';

const TITLE = document.title;

function showNumber(unread) {
    document.title = unread ? `(${unread}) ${TITLE}` : TITLE;
    // Solo nelle app installate; dove non c'è non succede niente
    const badge = unread ? navigator.setAppBadge?.(unread) : navigator.clearAppBadge?.();
    badge?.catch?.(() => {});
}

// onOpen(customerId): apre la conversazione
export function useMailAlerts(enabled, onOpen) {
    const attention = useMailAttention(enabled);
    const { count = 0, unread = 0, latest = null } = attention || {};
    const [toast, setToast] = useState(null);
    const seen = useRef(null); // data dell'ultima email già vista: quelle che c'erano all'apertura non si annunciano
    const open = useRef(onOpen);
    useEffect(() => { open.current = onOpen; });

    useEffect(() => { showNumber(enabled ? unread : 0); }, [enabled, unread]);

    useEffect(() => {
        if (!attention) return;
        const date = latest?.date || '';
        const isNew = seen.current !== null && date > seen.current;
        if (seen.current === null || isNew) seen.current = date;
        if (!isNew) { if (!latest) setToast(null); return; }
        if (!document.hidden) { setToast(latest); return; }
        // Scheda aperta ma non in vista: notifica del browser, se non arriva già quella push
        isSubscribedHere().catch(() => false).then(subscribed => {
            if (subscribed || !('Notification' in window) || Notification.permission !== 'granted') return;
            try {
                const note = new Notification(`Nuova email da ${latest.name}`, { body: latest.subject, icon: '/favicon.svg', tag: 'mail-new' });
                note.onclick = () => { window.focus(); note.close(); open.current(latest.customerId); };
            } catch { /* Android accetta solo le push */ }
        });
    }, [attention, latest]);

    // Aperto da una notifica: /?email=<cliente>, oppure un messaggio del service worker se il CRM era già aperto
    useEffect(() => {
        if (!enabled) return undefined;
        const follow = url => {
            const target = new URL(url, window.location.origin).searchParams;
            if (!target.has('email')) return false;
            setToast(null);
            open.current(target.get('email') || null);
            return true;
        };
        if (follow(window.location.href)) window.history.replaceState(null, '', window.location.pathname);
        const onMessage = e => { if (e.data?.type === 'crm-open') follow(e.data.url); };
        navigator.serviceWorker?.addEventListener('message', onMessage);
        return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
    }, [enabled]);

    const closeToast = useCallback(() => setToast(null), []);
    return { count, unread, toast, closeToast };
}
