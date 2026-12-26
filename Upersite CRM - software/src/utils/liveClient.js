// Dati che vivono sul server e cambiano da soli (email): chiamate e aggiornamento delle schermate aperte.
import { useCallback, useEffect, useRef, useState } from 'react';
import { CRM_REQUEST_HEADERS } from './storage';

export async function apiCall(path, body, options = {}) {
    let response;
    try {
        response = await fetch(`/api/${path}`, body === undefined ? undefined
            : { method: 'POST', headers: CRM_REQUEST_HEADERS, body: JSON.stringify(body), ...options });
    } catch {
        throw new Error('Il server del CRM non risponde');
    }
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(result.error || 'Operazione non riuscita'), { link: result.link, status: response.status });
    return result;
}

const FAST_MS = 1500;
const SLOW_MS = 20000;

function listen(events, handler) {
    events.forEach(name => window.addEventListener(name, handler));
    return () => events.forEach(name => window.removeEventListener(name, handler));
}

// Stato di /api/<area>/state (di un cliente, o di tutti), tenuto aggiornato finché la schermata è aperta.
// events: nomi degli eventi che lo fanno rileggere subito · isBusy(stato): sta succedendo qualcosa, si guarda più spesso
// (events e isBusy vanno definiti fuori dal componente)
export function useLiveState(area, customerId, events, isBusy) {
    const [state, setState] = useState(null);
    const [error, setError] = useState('');
    const alive = useRef(true);
    const revision = useRef(''); // ultima versione ricevuta: se non è cambiato niente il server non rimanda tutto

    const load = useCallback(async (poll = false) => {
        try {
            const next = await apiCall(`${area}/state?${poll ? 'poll=1&' : ''}revision=${encodeURIComponent(revision.current)}&customer=${encodeURIComponent(customerId || '')}`);
            if (!alive.current) return;
            if (next.unchanged) setState(prev => ({ ...prev, now: next.now }));
            else { revision.current = next.revision; setState(next); }
            setError('');
        } catch (e) {
            if (alive.current) setError(e.message);
        }
    }, [area, customerId]);

    const busy = !!state && isBusy(state);
    useEffect(() => {
        alive.current = true;
        load();
        const stop = listen(events, () => load());
        return () => { alive.current = false; stop(); };
    }, [load, events]);
    useEffect(() => {
        const timer = setInterval(() => { if (!document.hidden) load(true); }, busy ? FAST_MS : SLOW_MS);
        return () => clearInterval(timer);
    }, [load, busy]);

    return { state, error, reload: load };
}

// Cosa aspetta l'utente (null finché non si sa). Si guarda anche con la scheda in secondo piano, per avvisare
export function useAttention(area, enabled, events) {
    const [attention, setAttention] = useState(null);
    useEffect(() => {
        if (!enabled) return undefined;
        let alive = true;
        const check = () => apiCall(`${area}/attention`).then(r => { if (alive) setAttention(r); }, () => {});
        check();
        const timer = setInterval(check, 30000);
        const stop = listen(events, check);
        return () => { alive = false; clearInterval(timer); stop(); };
    }, [area, enabled, events]);
    return attention;
}
