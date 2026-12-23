// Email dal browser: parla con server/mail.js, che è l'unico a scrivere bozze, programmazione e storico.
import { useCallback, useEffect, useRef, useState } from 'react';
import { CRM_REQUEST_HEADERS } from './storage';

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

    const load = useCallback(async (poll = false) => {
        try {
            const next = await mailCall(`state?${poll ? 'poll=1&' : ''}customer=${encodeURIComponent(customerId || '')}`);
            if (!alive.current) return;
            setState(next);
            setError('');
        } catch (e) {
            if (alive.current) setError(e.message);
        }
    }, [customerId]);

    const busy = !!state?.items.some(i => i.status === 'sending' || (i.status === 'scheduled' && i.quick));
    useEffect(() => {
        alive.current = true;
        // eslint-disable-next-line react-hooks/set-state-in-effect -- lo stato arriva dopo la risposta del server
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

// Email che aspettano una decisione: numero sul pulsante in basso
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
