import { useState, useEffect, useCallback } from 'react';
import MasterPasswordInput from './MasterPasswordInput';
import { passkeySupported, listPasskeys, registerPasskey, removePasskey } from '../utils/passkey';

const when = (iso) => new Date(iso).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });

// Impostazioni → Sicurezza: dispositivi che entrano con Touch ID / Face ID.
// refreshKey: quando cambia (es. dopo un cambio password) l'elenco si rilegge.
export default function PasskeySettings({ refreshKey }) {
    const [supported, setSupported] = useState(null);
    const [passkeys, setPasskeys] = useState([]);
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const [busy, setBusy] = useState(false);

    const load = useCallback(() => listPasskeys().then(setPasskeys).catch(err => setError(err.message)), []);

    useEffect(() => { passkeySupported().then(setSupported); }, []);

    // La nuova password arriva sul server con il salvataggio, dopo un attimo: si ricontrolla
    useEffect(() => {
        load();
        const timer = setTimeout(load, 2500);
        return () => clearTimeout(timer);
    }, [load, refreshKey]);

    const handleAdd = async (e) => {
        e.preventDefault();
        if (busy) return;
        setError('');
        setSuccess('');
        setBusy(true);
        try {
            if (await registerPasskey(password)) {
                setPassword('');
                setSuccess('Dispositivo attivato: dal prossimo accesso puoi usarlo al posto della password.');
                await load();
            }
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    const handleRemove = async (passkey) => {
        if (!window.confirm(`Rimuovere l'accesso con "${passkey.name}"? Quel dispositivo dovrà usare la password.`)) return;
        setError('');
        setSuccess('');
        try {
            await removePasskey(passkey.id);
            await load();
        } catch (err) {
            setError(err.message);
        }
    };

    return (
        <div className="settings-section" style={{ marginBottom: '32px', padding: '20px', background: 'var(--bg-hover)', borderRadius: 'var(--radius-lg)' }}>
            <h3 style={{ fontSize: '0.9rem', marginBottom: '8px', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Touch ID / Face ID</h3>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)', marginBottom: '16px' }}>
                Entra nel CRM con l'impronta o il volto. La password resta valida e serve ancora per la sezione Accessi e per confermare le operazioni delicate.
            </p>

            {passkeys.map(p => (
                <div key={p.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '12px', marginBottom: '8px', background: 'var(--bg-input)', borderRadius: 'var(--radius-md)' }}>
                    <div>
                        <div style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-primary)' }}>{p.name}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>
                            {p.rpId} · attivato il {when(p.createdAt)} · {p.lastUsedAt ? `ultimo accesso il ${when(p.lastUsedAt)}` : 'mai usato'}
                        </div>
                    </div>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleRemove(p)}>Rimuovi</button>
                </div>
            ))}

            {supported === false && (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    Qui non si può attivare: serve un dispositivo con Touch ID, Face ID o simili, con il CRM aperto da un indirizzo https.
                </div>
            )}

            {supported && (
                <form onSubmit={handleAdd} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div className="detail-group">
                        <label className="input-label" htmlFor="passkey-password">Password per confermare</label>
                        <MasterPasswordInput id="passkey-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" />
                    </div>
                    <button type="submit" className="btn btn-primary" disabled={busy || !password} style={{ width: '100%', justifyContent: 'center' }}>
                        👆 Attiva Touch ID / Face ID su questo dispositivo
                    </button>
                </form>
            )}

            {error && <div role="alert" style={{ color: 'var(--danger)', fontSize: '0.8rem', fontWeight: 600, marginTop: '8px' }}>⚠️ {error}</div>}
            {success && <div role="status" style={{ color: 'var(--success)', fontSize: '0.8rem', fontWeight: 600, marginTop: '8px' }}>✅ {success}</div>}
        </div>
    );
}
