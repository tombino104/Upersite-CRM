import { useEffect, useRef, useState } from 'react';
import { BellRing, Check, Copy, ExternalLink, FileUp, Mail } from 'lucide-react';
import { usePushHere } from './PushToggle';
import { mailCall, notifyMailChanged } from '../utils/mailClient';

// Scheda "Casella": collegamento a Gmail (con l'app Google dell'utente), nome del mittente, firma e ordine in Gmail.

const PERSONAL_APP_URL = 'https://console.cloud.google.com/auth/overview/personal';
const GMAIL_API_URL = 'https://console.cloud.google.com/apis/library/gmail.googleapis.com';
const CALLBACK_PATH = '/api/mail/google/callback';

// Google accetta solo https, oppure il computer stesso
const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
const canLink = window.location.protocol === 'https:' || isLocal;
const callbackUrl = window.location.origin + CALLBACK_PATH;

const OutLink = ({ href, children }) => <a className="btn btn-secondary btn-sm" href={href} target="_blank" rel="noopener noreferrer">{children} <ExternalLink size={13} /></a>;

// Il file che Google fa scaricare: { web: { client_id, client_secret, project_id, redirect_uris } }
function readGoogleFile(text) {
    let data;
    try { data = JSON.parse(text); } catch { throw new Error('Questo non è il file scaricato da Google (JSON)'); }
    if (data?.installed) throw new Error('L\'app creata è di tipo "Desktop": rifalla scegliendo "Applicazione web"');
    const web = data?.web;
    if (!web?.client_id || !web?.client_secret) throw new Error('In questo file mancano i dati dell\'app: scaricalo di nuovo da Google');
    // Il file si scarica una volta sola: se l'indirizzo manca si avvisa, ma si può averlo aggiunto dopo
    const missing = Array.isArray(web.redirect_uris) ? !web.redirect_uris.includes(callbackUrl) : false;
    return { clientId: web.client_id, clientSecret: web.client_secret, projectId: web.project_id || '', missing };
}

function CopyField({ value }) {
    const [copied, setCopied] = useState(false);
    const input = useRef(null);
    const copy = async () => {
        try { await navigator.clipboard.writeText(value); } catch { input.current?.select(); document.execCommand('copy'); }
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };
    return (
        <div className="ml-copy">
            <input ref={input} className="cm-field" readOnly value={value} aria-label="Indirizzo da incollare su Google" onFocus={e => e.target.select()} />
            <button type="button" className="btn btn-secondary btn-sm" onClick={copy}>{copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copiato' : 'Copia'}</button>
        </div>
    );
}

function Message({ message }) {
    if (!message) return null;
    return (
        <div className={`ml-message ${message.ok ? 'ok' : 'bad'}`} role={message.ok ? 'status' : 'alert'}>
            {message.text}{' '}
            {message.link && <a href={message.link} target="_blank" rel="noopener noreferrer">Apri la pagina di Google</a>}
        </div>
    );
}

// ── Notifiche ──

function Alerts() {
    const push = usePushHere();
    return (
        <div className="ml-push">
            <span className="cm-label">Notifiche su questo dispositivo</span>
            {!push.supported ? <p>Qui non si possono attivare: apri il CRM dal suo indirizzo https. Su iPhone aggiungilo prima alla schermata Home.</p> : (
                <div className="cm-row">
                    {push.here ? <><span className="ml-ok"><Check size={15} /> Attive</span><button type="button" className="cm-link muted" disabled={push.busy} onClick={push.disable}>Disattiva</button></>
                        : <button type="button" className="btn btn-secondary btn-sm" disabled={push.busy || push.here === null} onClick={push.enable}><BellRing size={14} /> Attiva</button>}
                </div>
            )}
            {push.error && <div className="cm-error" role="alert">{push.error}</div>}
        </div>
    );
}

// ── Collegamento ──

function LinkSteps({ app, setApp, onLink, busy }) {
    const [manual, setManual] = useState(false);
    const [error, setError] = useState('');
    const fileInput = useRef(null);
    const load = async file => {
        if (!file) return;
        setError('');
        try { setApp(readGoogleFile(await file.text())); } catch (e) { setApp({ clientId: '', clientSecret: '', projectId: '' }); setError(e.message); }
    };
    const loaded = !!(app.clientId && app.clientSecret);
    return (
        <ol className="ml-steps">
            <li>
                <b>Crea la tua app su Google</b>
                <p>Entra con l'account da cui vuoi inviare. Come tipo scegli <b>Applicazione web</b> e negli <b>URI di reindirizzamento autorizzati</b> incolla questo indirizzo:</p>
                <CopyField value={callbackUrl} />
                <div className="cm-row"><OutLink href={PERSONAL_APP_URL}>Apri Google</OutLink></div>
                <p>Creala da questo pulsante: quelle fatte dalla pagina normale di Google Cloud si scollegano ogni 7 giorni.</p>
            </li>
            <li className={loaded ? 'done' : ''}>
                <b>Carica il file</b>
                <p>Quando l'app è pronta Google mostra <b>Scarica JSON</b>: scaricalo e caricalo qui. Lo mostra una volta sola.</p>
                <div className="cm-row">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => fileInput.current?.click()}><FileUp size={14} /> {loaded && !manual ? 'Cambia file' : 'Carica il file'}</button>
                    {loaded && !manual && <span className="ml-ok"><Check size={15} /> File letto</span>}
                    {!loaded && !manual && <button type="button" className="cm-link muted" onClick={() => setManual(true)}>Preferisco incollare i dati</button>}
                    <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={e => { setManual(false); load(e.target.files?.[0]); e.target.value = ''; }} />
                </div>
                {error && <div className="cm-error" role="alert">{error}</div>}
                {app.missing && <div className="cm-missing" role="status">Quando hai creato l'app mancava l'indirizzo del punto 1. Aggiungilo su Google negli URI di reindirizzamento, altrimenti il collegamento dà errore.</div>}
                {manual && (
                    <>
                        <label className="cm-label" htmlFor="ml-client">ID client</label>
                        <input id="ml-client" className="cm-field" value={app.clientId} placeholder="….apps.googleusercontent.com" autoComplete="off" onChange={e => setApp({ ...app, clientId: e.target.value.trim() })} />
                        <label className="cm-label" htmlFor="ml-secret">Client secret</label>
                        <input id="ml-secret" className="cm-field" type="password" value={app.clientSecret} autoComplete="new-password" onChange={e => setApp({ ...app, clientSecret: e.target.value.trim() })} />
                    </>
                )}
            </li>
            <li>
                <b>Attiva la Gmail API</b>
                <p>Apri la pagina, controlla che in alto ci sia il progetto appena creato e premi <b>Abilita</b>.</p>
                <div className="cm-row"><OutLink href={app.projectId ? `${GMAIL_API_URL}?project=${encodeURIComponent(app.projectId)}` : GMAIL_API_URL}>Apri Gmail API</OutLink></div>
            </li>
            <li>
                <b>Dai il permesso</b>
                <p>Google ti chiede se il CRM può leggere, inviare e spostare la posta: lascia tutte le spunte. Poi ti arriva un'email di prova.</p>
                <div className="cm-row"><button type="button" className="btn btn-primary" disabled={!loaded || busy} onClick={() => onLink(app)}><Mail size={16} /> Collega Gmail</button></div>
            </li>
        </ol>
    );
}

export default function MailAccount({ state, reload }) {
    const { account } = state;
    const [app, setApp] = useState({ clientId: '', clientSecret: '', projectId: '' });
    const [newApp, setNewApp] = useState(false); // ricollegare con un'altra app Google
    const [waiting, setWaiting] = useState(null); // { url, blocked }: si aspetta la conferma su Google
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState(null);
    const [askRemove, setAskRemove] = useState(false);
    const [f, setF] = useState(() => ({ fromName: account.fromName, signature: account.signature, dailyLimit: account.dailyLimit, moveToLabel: account.moveToLabel, checkEvery: account.checkEvery }));
    const [formMessage, setFormMessage] = useState(null);
    const set = changes => { setF(prev => ({ ...prev, ...changes })); setFormMessage(null); };

    const refresh = async () => { await reload(); notifyMailChanged(); };
    const test = async () => {
        setBusy(true);
        setMessage(null);
        try {
            const { sentTo } = await mailCall('account/test', {});
            setMessage({ ok: true, text: `Tutto a posto: ti ho mandato un'email di prova a ${sentTo}.` });
        } catch (e) { setMessage({ text: e.message, link: e.link, test: true }); }
        await refresh();
        setBusy(false);
    };

    const link = async client => {
        setMessage(null);
        // La finestra va aperta subito, nel clic: dopo la risposta del server il browser la bloccherebbe
        const popup = window.open('', 'crm-gmail', 'popup,width=520,height=680');
        try {
            const { url } = await mailCall('google/start', client ? { clientId: client.clientId, clientSecret: client.clientSecret } : {});
            if (popup) popup.location.href = url;
            setWaiting({ url, blocked: !popup });
        } catch (e) {
            popup?.close();
            setMessage({ text: e.message });
        }
    };

    const finished = useRef(null);
    useEffect(() => {
        finished.current = async result => {
            setWaiting(null);
            if (result.status !== 'done') { setMessage({ text: result.error || 'Gmail non è stato collegato: riprova' }); return; }
            setApp({ clientId: '', clientSecret: '', projectId: '' });
            setNewApp(false);
            await test();
        };
    });
    useEffect(() => {
        if (!waiting) return undefined;
        let stop = false;
        const timer = setInterval(async () => {
            const result = await mailCall('google/status').catch(() => null); // rete assente un attimo: si riprova
            if (stop || !result || result.status === 'waiting') return;
            stop = true;
            clearInterval(timer);
            finished.current(result);
        }, 1500);
        return () => { stop = true; clearInterval(timer); };
    }, [waiting]);

    const remove = async () => {
        if (!askRemove) { setAskRemove(true); return; }
        setAskRemove(false);
        setBusy(true);
        try {
            const { revoked } = await mailCall('account/remove', {});
            setMessage(revoked ? { ok: true, text: 'Gmail scollegato e permesso tolto da Google. Le email in programma sono ferme.' }
                : { ok: true, text: 'Gmail scollegato dal CRM. Google non ha risposto: per sicurezza togli il permesso anche da lì.', link: 'https://myaccount.google.com/connections' });
        } catch (e) { setMessage({ text: e.message }); }
        await refresh();
        setBusy(false);
    };
    const save = async e => {
        e.preventDefault();
        setBusy(true);
        try { await mailCall('account', f); setFormMessage({ ok: true, text: 'Salvato.' }); } catch (err) { setFormMessage({ text: err.message }); }
        await refresh();
        setBusy(false);
    };

    let connection;
    if (waiting) {
        connection = (
            <div className="ml-box">
                <b>Conferma nella finestra di Google</b>
                <p>{waiting.blocked ? 'Il browser ha bloccato la finestra: aprila da qui.' : 'Quando hai finito, qui si aggiorna da solo.'}</p>
                <div className="cm-row">
                    <a className={`btn btn-sm ${waiting.blocked ? 'btn-primary' : 'btn-secondary'}`} href={waiting.url} target="_blank" rel="noopener noreferrer">{waiting.blocked ? 'Apri Google' : 'Riapri la finestra'} <ExternalLink size={13} /></a>
                    <button type="button" className="cm-link muted" onClick={() => setWaiting(null)}>Annulla</button>
                </div>
            </div>
        );
    } else if (account.ready && !account.canRead) {
        connection = (
            <div className="ml-box warn">
                <b>{account.email} può solo inviare</b>
                <p>Per ricevere le risposte nel CRM Google deve darti un permesso in più: basta ricollegare una volta, con la stessa app.</p>
                <div className="cm-row">
                    <button type="button" className="btn btn-primary btn-sm" disabled={busy || !canLink} onClick={() => link()}><Mail size={14} /> Ricollega Gmail</button>
                    <button type="button" className="cm-link muted" disabled={busy} onClick={remove}>{askRemove ? 'Scollega davvero' : 'Scollega'}</button>
                </div>
                {!canLink && <p>Apri prima il CRM dal suo indirizzo https.</p>}
            </div>
        );
    } else if (account.ready) {
        connection = (
            <div className="ml-box ok">
                <b><Check size={16} /> {account.email}</b>
                <p>Il CRM cerca solo le email degli indirizzi nelle schede dei clienti e le risposte nelle loro conversazioni: le altre non le apre. Non devi rinnovare niente.</p>
                <div className="cm-row">
                    <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={test}>Manda una prova</button>
                    <button type="button" className="cm-link muted" disabled={busy} onClick={remove}>{askRemove ? 'Scollega davvero' : 'Scollega'}</button>
                </div>
            </div>
        );
    } else if (!canLink) {
        connection = (
            <div className="ml-box warn">
                <b>Apri il CRM dal suo indirizzo https</b>
                <p>Google non accetta il collegamento da {window.location.origin}. Basta farlo una volta da un indirizzo https con un dominio: poi le email partono comunque, da qualunque indirizzo apri il CRM.</p>
            </div>
        );
    } else if (account.lost && !newApp) {
        connection = (
            <div className="ml-box warn">
                <b>Google ha scollegato {account.email}</b>
                <p>{account.testApp ? 'È durato 7 giorni: la tua app Google è rimasta in "Test". Creane una nuova dal pulsante qui sotto e non succede più.'
                    : 'Succede se cambi la password di Google o togli il permesso.'} Finché non ricolleghi, le email programmate restano ferme.</p>
                <div className="cm-row">
                    <button type="button" className={`btn btn-sm ${account.testApp ? 'btn-secondary' : 'btn-primary'}`} onClick={() => link()}>Ricollega Gmail</button>
                    {account.testApp ? <button type="button" className="btn btn-primary btn-sm" onClick={() => setNewApp(true)}>Crea una nuova app</button>
                        : <button type="button" className="cm-link muted" onClick={() => setNewApp(true)}>Usa un'altra app Google</button>}
                </div>
            </div>
        );
    } else {
        connection = <LinkSteps app={app} setApp={setApp} onLink={link} busy={busy} />;
    }

    return (
        <div className="ml-account">
            {connection}
            {/* Permesso perso durante la prova: lo dice già il riquadro qui sopra */}
            {!(account.lost && message?.test) && <Message message={message} />}
            {!state.encrypted && (
                <p className="ml-hint">Attenzione: qui i dati del CRM non sono cifrati, quindi anche il permesso di Google resta in chiaro sul disco di questo computer. Su Umbrel è cifrato.</p>
            )}

            <form className="ml-sender" onSubmit={save} autoComplete="off">
                <h4>Posta in arrivo</h4>
                <label className="cm-label" htmlFor="ml-every">Controlla se è arrivata posta</label>
                <select id="ml-every" className="cm-field" style={{ maxWidth: 220 }} value={f.checkEvery} onChange={e => set({ checkEvery: Number(e.target.value) })}>
                    {[1, 2, 5, 10, 15, 30, 60].map(n => <option key={n} value={n}>{n === 1 ? 'Ogni minuto' : n === 60 ? 'Ogni ora' : `Ogni ${n} minuti`}</option>)}
                </select>
                <p className="ml-hint">Lo fa il server, anche con il CRM chiuso. Avvisa solo per le email dei clienti che hai nel CRM.</p>
                <Alerts />
                <h4 className="ml-next">Mittente</h4>
                <div className="ml-two">
                    <div>
                        <label className="cm-label" htmlFor="ml-from">Nome</label>
                        <input id="ml-from" className="cm-field" value={f.fromName} placeholder="Nome che vede il cliente" onChange={e => set({ fromName: e.target.value })} />
                    </div>
                    <div>
                        <label className="cm-label" htmlFor="ml-limit">Massimo email in 24 ore</label>
                        <input id="ml-limit" className="cm-field" type="number" min="1" max="500" value={f.dailyLimit} onChange={e => set({ dailyLimit: e.target.value })} />
                    </div>
                </div>
                <label className="cm-label" htmlFor="ml-signature">Firma ([firma] nei modelli)</label>
                <textarea id="ml-signature" className="cm-field short" rows={3} value={f.signature} placeholder={'Nome\nStudio\nTelefono'} onChange={e => set({ signature: e.target.value })} />
                <label className="cm-check">
                    <input type="checkbox" checked={f.moveToLabel} onChange={e => set({ moveToLabel: e.target.checked })} />
                    Sposta le email dei clienti dalla posta in arrivo di Gmail all'etichetta «CRM»
                </label>
                <p className="ml-hint">Vale per quelle che arrivano da quando hai collegato la casella. In Gmail non si elimina niente.</p>
                <Message message={formMessage} />
                <div className="ml-actions"><button type="submit" className={`btn ${account.ready ? 'btn-primary' : 'btn-secondary'}`} disabled={busy}>Salva</button></div>
            </form>
        </div>
    );
}
