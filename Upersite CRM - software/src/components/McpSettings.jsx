import { useState, useEffect, useCallback } from 'react';
import MasterPasswordInput from './MasterPasswordInput';
import { CRM_REQUEST_HEADERS } from '../utils/storage';

async function call(action, body) {
    let response;
    try {
        response = await fetch(`/api/mcp/${action}`, body === undefined ? undefined : { method: 'POST', headers: CRM_REQUEST_HEADERS, body: JSON.stringify(body) });
    } catch {
        throw new Error('Il server del CRM non risponde');
    }
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
        if (response.status === 429) throw new Error(`Troppi tentativi: riprova tra ${result.retryAfter || 15} secondi`);
        throw new Error(result.error || 'Operazione non riuscita');
    }
    return result;
}

const when = (iso) => iso ? new Date(iso).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' }) : 'mai';

// Impostazioni → Sicurezza: server MCP (sola lettura) per collegare un assistente AI al CRM.
export default function McpSettings() {
    const [status, setStatus] = useState(null);
    const [password, setPassword] = useState('');
    const [name, setName] = useState('');
    const [days, setDays] = useState(30);
    const [newToken, setNewToken] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const endpoint = `${window.location.origin}/mcp`;

    const load = useCallback(() => call('status').then(setStatus).catch(e => setError(e.message)), []);
    useEffect(() => { load(); }, [load]);

    const run = async (fn) => {
        if (busy) return;
        setBusy(true); setError('');
        try { await fn(); } catch (e) { setError(e.message); } finally { setBusy(false); }
    };

    const toggle = (enabled) => run(async () => {
        setStatus(await call('enable', { enabled, password }));
        setPassword('');
        if (!enabled) setNewToken('');
    });
    const create = (e) => { e.preventDefault(); run(async () => {
        const result = await call('token', { name, days: Number(days), password });
        setNewToken(result.token); setStatus(result); setName(''); setPassword('');
    }); };
    const revoke = (t) => {
        if (!window.confirm(`Revocare la chiave "${t.name}"? Chi la usa non potrà più accedere.`)) return;
        run(async () => setStatus(await call('revoke', { id: t.id })));
    };

    return (
        <div className="settings-section" style={{ marginBottom: '32px', padding: '20px', background: 'var(--bg-hover)', borderRadius: 'var(--radius-lg)' }}>
            <h3 style={{ fontSize: '0.9rem', marginBottom: '8px', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Server MCP · assistenti AI</h3>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-tertiary)', marginBottom: '16px' }}>
                Permette a un assistente AI (come Claude) di <strong>consultare</strong> il CRM: cercare clienti, leggere le schede, vedere le scadenze.
                È di <strong>sola lettura</strong>: non può modificare né cancellare nulla. Le credenziali della sezione Accessi, i file e le chiavi AI non escono mai.
                Ogni chiave ha una scadenza e si revoca quando vuoi. Usalo solo da un indirizzo https (Tailscale o Cloudflare Tunnel), mai aprendo la porta a internet.
            </p>

            {status && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div style={{ fontSize: '0.85rem', color: 'var(--text-primary)' }}>
                        Stato: <strong>{status.enabled ? 'acceso' : 'spento'}</strong>
                        {status.enabled && <> · indirizzo: <code style={{ userSelect: 'all' }}>{endpoint}</code></>}
                    </div>

                    {!status.enabled ? (
                        <form className="detail-group" onSubmit={e => { e.preventDefault(); if (password && !busy) toggle(true); }}>
                            <label className="input-label" htmlFor="mcp-password">Password per confermare</label>
                            <MasterPasswordInput id="mcp-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" />
                            <button type="button" className="btn btn-primary" disabled={busy || !password} style={{ marginTop: '8px' }} onClick={() => toggle(true)}>Accendi il server MCP</button>
                        </form>
                    ) : (
                        <>
                            {newToken && (
                                <div role="status" style={{ background: 'var(--bg-input)', border: '1px solid var(--success)', borderRadius: 'var(--radius-md)', padding: '12px' }}>
                                    <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--success)', marginBottom: '6px' }}>Chiave creata: copiala adesso, non verrà mostrata di nuovo</div>
                                    <code style={{ display: 'block', wordBreak: 'break-all', userSelect: 'all', fontSize: '0.8rem' }}>{newToken}</code>
                                    <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
                                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigator.clipboard?.writeText(newToken)}>Copia</button>
                                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNewToken('')}>Ho copiato, chiudi</button>
                                    </div>
                                </div>
                            )}

                            {status.tokens.map(t => (
                                <div key={t.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '10px 12px', background: 'var(--bg-input)', borderRadius: 'var(--radius-md)', opacity: t.expired ? 0.55 : 1 }}>
                                    <div>
                                        <div style={{ fontSize: '0.9rem', fontWeight: 600 }}>{t.name}{t.expired ? ' · scaduta' : ''}</div>
                                        <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)' }}>creata {when(t.createdAt)} · scade {when(t.expiresAt)} · ultimo uso {when(t.lastUsedAt)}</div>
                                    </div>
                                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => revoke(t)}>Revoca</button>
                                </div>
                            ))}

                            <form onSubmit={create} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <label className="input-label" htmlFor="mcp-name">Nuova chiave</label>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: '8px' }}>
                                    <input id="mcp-name" className="input" value={name} onChange={e => setName(e.target.value)} placeholder="Nome (es. Claude sul Mac)" maxLength={60} />
                                    <select className="input" value={days} onChange={e => setDays(e.target.value)} aria-label="Scadenza">
                                        <option value={7}>7 giorni</option><option value={30}>30 giorni</option><option value={90}>90 giorni</option><option value={365}>1 anno</option>
                                    </select>
                                </div>
                                <MasterPasswordInput value={password} onChange={e => setPassword(e.target.value)} placeholder="Password per confermare" aria-label="Password per confermare" />
                                <button type="submit" className="btn btn-primary" disabled={busy || !password || name.trim().length < 2}>Crea chiave</button>
                            </form>

                            <details>
                                <summary style={{ cursor: 'pointer', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Ultimi accessi ({status.audit.length})</summary>
                                <div style={{ fontSize: '0.75rem', color: 'var(--text-tertiary)', marginTop: '6px', maxHeight: '160px', overflow: 'auto' }}>
                                    {status.audit.length === 0 && 'Nessun accesso dall\'ultimo riavvio.'}
                                    {status.audit.map((a, i) => <div key={i}>{when(a.at)} · {a.token || 'sconosciuto'} · {a.tool || a.method} · {a.ok ? 'ok' : `rifiutato${a.reason ? ` (${a.reason})` : ''}`}</div>)}
                                </div>
                            </details>

                            <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: '10px' }}>
                                <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => toggle(false)}>Spegni il server MCP</button>
                            </div>
                        </>
                    )}
                </div>
            )}
            {error && <div role="alert" style={{ color: 'var(--danger)', fontSize: '0.8rem', fontWeight: 600, marginTop: '8px' }}>⚠️ {error}</div>}
        </div>
    );
}
