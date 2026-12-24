import { useCallback, useEffect, useState } from 'react';
import { BellRing, X } from 'lucide-react';
import { disablePush, enablePush, isSubscribedHere, pushSupported } from '../utils/push';

// Notifiche su questo dispositivo, da accendere dalla finestra Email (le altre opzioni sono in Impostazioni → Sicurezza).

const HIDE_KEY = 'crm-push-hint-off';

export function usePushHere() {
    const supported = pushSupported();
    const [here, setHere] = useState(null); // null = non si sa ancora
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const load = useCallback(() => isSubscribedHere().then(setHere, () => setHere(false)), []);
    useEffect(() => { if (supported) load(); }, [supported, load]);
    const run = async work => {
        setBusy(true);
        setError('');
        try { await work(); } catch (e) { setError(e.message); }
        await load();
        setBusy(false);
    };
    return { supported, here, busy, error, enable: () => run(enablePush), disable: () => run(disablePush) };
}

// Riga sopra l'elenco delle conversazioni, finché non le accendi o non la chiudi
export function PushHint() {
    const push = usePushHere();
    const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(HIDE_KEY) === '1'; } catch { return false; } });
    if (hidden || !push.supported || push.here !== false) return null;
    const hide = () => { try { localStorage.setItem(HIDE_KEY, '1'); } catch { /* vale solo per adesso */ } setHidden(true); };
    return (
        <div className="mb-hint">
            <button type="button" className="cm-link" disabled={push.busy} onClick={push.enable}><BellRing size={14} aria-hidden="true" /> Avvisami quando arriva un&apos;email</button>
            <button type="button" className="mb-hint-x" aria-label="Non mostrare più" title="Non mostrare più" onClick={hide}><X size={14} /></button>
            {push.error && <p className="mb-error" role="alert">{push.error}</p>}
        </div>
    );
}
