import { useState, useEffect, useCallback } from 'react';
import { pushSupported, pushStatus, isSubscribedHere, enablePush, disablePush, setPushHour, sendPushTest } from '../utils/push';

// Impostazioni → Sicurezza: notifiche push delle scadenze (attività e rate), anche con il CRM chiuso.
export default function PushSettings() {
    const [status, setStatus] = useState(null);
    const [here, setHere] = useState(false);
    const [error, setError] = useState('');
    const [info, setInfo] = useState('');
    const [busy, setBusy] = useState(false);
    const supported = pushSupported();

    const load = useCallback(async () => {
        try {
            setStatus(await pushStatus());
            setHere(await isSubscribedHere());
        } catch (e) { setError(e.message); }
    }, []);
    useEffect(() => { load(); }, [load]);

    const run = async (fn, ok) => {
        if (busy) return;
        setBusy(true); setError(''); setInfo('');
        try { const r = await fn(); if (ok) setInfo(typeof ok === 'function' ? ok(r) : ok); await load(); }
        catch (e) { setError(e.message); }
        finally { setBusy(false); }
    };

    return (
        <div className="settings-section" style={{ marginBottom: '32px', padding: '20px', background: 'var(--bg-hover)', borderRadius: 'var(--radius-lg)' }}>
            <h3 style={{ fontSize: '0.9rem', marginBottom: '8px', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Notifiche push</h3>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)', marginBottom: '16px' }}>
                Ogni giorno, all'ora scelta, il server ti avvisa delle attività e delle rate in scadenza o scadute, anche con il CRM chiuso.
                Il testo della notifica è cifrato: il servizio del browser lo trasporta ma non lo legge.
            </p>

            {!supported && (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    Qui non si possono attivare: servono un browser con notifiche push e il CRM aperto da un indirizzo https (o da localhost). Su iPhone e iPad il CRM va prima aggiunto alla schermata Home.
                </div>
            )}

            {supported && status && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div style={{ fontSize: '0.85rem', color: 'var(--text-primary)' }}>
                        {status.count} {status.count === 1 ? 'dispositivo iscritto' : 'dispositivi iscritti'} · questo dispositivo: <strong>{here ? 'attivo' : 'non attivo'}</strong>
                    </div>
                    <div className="detail-group">
                        <label className="input-label" htmlFor="push-hour">Ora del riepilogo giornaliero</label>
                        <select id="push-hour" className="input" value={status.hour} disabled={busy}
                            onChange={e => run(() => setPushHour(Number(e.target.value)), 'Ora aggiornata')}>
                            {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}
                        </select>
                    </div>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        {!here
                            ? <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(enablePush, 'Notifiche attivate su questo dispositivo')}>🔔 Attiva su questo dispositivo</button>
                            : <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => run(disablePush, 'Notifiche disattivate su questo dispositivo')}>Disattiva su questo dispositivo</button>}
                        {status.count > 0 && (
                            <button type="button" className="btn btn-ghost" disabled={busy}
                                onClick={() => run(sendPushTest, r => (r.sent ? 'Notifica di prova inviata' : 'Il servizio del browser non ha accettato la prova: riprova o riattiva le notifiche'))}>
                                Invia una prova
                            </button>
                        )}
                    </div>
                </div>
            )}

            {error && <div role="alert" style={{ color: 'var(--danger)', fontSize: '0.8rem', fontWeight: 600, marginTop: '8px' }}>⚠️ {error}</div>}
            {info && <div role="status" style={{ color: 'var(--success)', fontSize: '0.8rem', fontWeight: 600, marginTop: '8px' }}>✅ {info}</div>}
        </div>
    );
}
