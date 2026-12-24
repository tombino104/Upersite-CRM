import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Clock, ExternalLink, Mail, MessageCircleReply, PenLine, RefreshCw, Reply, Search, TriangleAlert, UserPlus } from 'lucide-react';
import ConfirmLink from './ConfirmLink';
import MailComposer from './MailComposer';
import MailText from './MailText';
import { draftFrom, gmailUrl, mailCall, mailDate, notifyMailChanged, shortDate, statusText, useMail } from '../utils/mailClient';
import { templatesOf } from '../utils/mailTemplates';

// Casella di posta: a sinistra i clienti con cui ti scrivi, a destra la conversazione e la risposta.

const PREFIX = { out: 'Tu: ', draft: 'Bozza: ' };
const EDITABLE = ['held', 'failed', 'stopped'];
const initials = name => String(name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const matches = (customer, words) => {
    const text = [customer.name, customer.company, customer.email, ...(customer.extraEmails || [])].join(' ').toLowerCase();
    return words.every(w => text.includes(w));
};

// ── Un'email della conversazione ──

function Bubble({ entry, tz, email, customer, run, onEdit, onAddAddress }) {
    const received = entry.source === 'gmail';
    const incoming = received && entry.dir === 'in';
    const waiting = !received && entry.status !== 'sent';
    const bad = entry.failed || entry.bounced || ['held', 'failed', 'uncertain'].includes(entry.status);
    const when = received ? mailDate(entry.date, tz) : waiting || entry.bounced ? statusText(entry, tz) : mailDate(entry.sentAt, tz);
    const stranger = incoming && !entry.address && !entry.failed;
    return (
        <article className={`mb-mail ${incoming ? 'in' : 'out'}${waiting ? ' waiting' : ''}${bad ? ' bad' : ''}`}>
            <header>
                {bad ? <TriangleAlert size={14} aria-hidden="true" /> : waiting && <Clock size={14} aria-hidden="true" />}
                <b>{entry.failed ? 'Email non consegnata' : incoming ? entry.from.name || customer.name : 'Tu'}</b>
                {entry.auto && !entry.failed && <span>risposta automatica</span>}
                <time>{when}</time>
            </header>
            {entry.showSubject && entry.subject && <h5>{entry.subject}</h5>}
            <MailText text={received ? entry.text : entry.body} quoted={entry.quoted} files={received ? entry.files : entry.attachments} gmail={{ email, threadId: entry.threadId }} />
            {entry.error && <p className="mb-error">{entry.error}{entry.retryAt ? ` Riprovo ${mailDate(entry.retryAt, tz)}.` : ''}</p>}
            {stranger && (
                <p className="mb-stranger">Scrive da {entry.from.address}, che non è nella scheda.{' '}
                    <button type="button" className="cm-link" onClick={() => onAddAddress(entry.from.address)}><UserPlus size={13} /> Aggiungi alla scheda</button>
                </p>
            )}
            {waiting && (
                <div className="cm-row">
                    {entry.status === 'scheduled' && <button type="button" className="btn btn-secondary btn-sm" onClick={() => run('cancel', { id: entry.id }, () => onEdit(entry.id, entry.quick ? '' : entry.sendAt))}>{entry.quick ? 'Annulla invio' : 'Modifica'}</button>}
                    {entry.status === 'draft' && <button type="button" className="btn btn-secondary btn-sm" onClick={() => onEdit(entry.id)}>Apri</button>}
                    {EDITABLE.includes(entry.status) && <button type="button" className="btn btn-secondary btn-sm" onClick={() => onEdit(entry.id)}>Rivedi e invia</button>}
                    {entry.status === 'uncertain' && (
                        <>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => run('resolve', { id: entry.id, sent: true })}>È partita</button>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => run('resolve', { id: entry.id, sent: false }, () => onEdit(entry.id))}>Non è partita</button>
                        </>
                    )}
                    {!['scheduled', 'sending'].includes(entry.status) && <ConfirmLink label="Elimina" confirm="Elimina davvero" onConfirm={() => run('delete', { id: entry.id })} />}
                </div>
            )}
        </article>
    );
}

// ── Conversazione con un cliente ──

function Conversation({ customer, settings, onBack, onOpenCustomer, onOpenAccount, onUpdateCustomer }) {
    const { state, error, reload } = useMail(customer.id);
    const [open, setOpen] = useState(null); // bozza aperta: { id, sendAt } · null = la più recente · { id: '' } = nessuna
    const [actionError, setActionError] = useState('');
    const [busy, setBusy] = useState(false);
    const thread = useRef(null);
    const templates = useMemo(() => templatesOf(settings), [settings]);

    const run = async (route, body, after) => {
        setBusy(true);
        setActionError('');
        try {
            const result = await mailCall(route, body);
            await reload();
            after?.(result);
            notifyMailChanged();
        } catch (e) { setActionError(e.message); reload(); } finally { setBusy(false); }
    };
    const edit = (id, sendAt = '') => setOpen({ id, sendAt });

    // Aperta la conversazione, le email risultano lette (anche in Gmail)
    const unread = !!state?.messages.some(m => m.unread);
    useEffect(() => {
        if (!unread) return undefined;
        const read = () => { if (!document.hidden) mailCall('read', { customerId: customer.id }).then(notifyMailChanged, () => {}); };
        read();
        document.addEventListener('visibilitychange', read);
        return () => document.removeEventListener('visibilitychange', read);
    }, [unread, customer.id]);

    const { entries, drafts, lastIn, lastSent } = useMemo(() => {
        const items = (state?.items || []).filter(i => i.kind !== 'reply');
        const at = e => e.date || e.sentAt || e.sendAt || e.updatedAt;
        const list = [...(state?.messages || []).map(m => ({ ...m, source: 'gmail' })), ...items.filter(i => i.status !== 'draft')].sort((a, b) => at(a).localeCompare(at(b)));
        // L'oggetto si ripete solo quando cambia
        const plain = s => String(s || '').replace(/^((re|r|fwd?|i)\s*:\s*)+/i, '').trim().toLowerCase();
        const shown = list.map((e, i) => ({ ...e, showSubject: i === 0 || plain(e.subject) !== plain(list[i - 1].subject) }));
        return {
            entries: shown,
            drafts: items.filter(i => i.status === 'draft').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
            lastIn: [...(state?.messages || [])].reverse().find(m => m.dir === 'in' && !m.failed),
            lastSent: [...items].reverse().find(i => i.status === 'sent'),
        };
    }, [state]);

    // Si parte dall'ultima email, e ci si torna quando ne arriva o ne parte una
    const count = entries.length;
    useEffect(() => { const el = thread.current; if (el) el.scrollTop = el.scrollHeight; }, [count]);
    // Chi è in fondo ci resta anche quando si carica una foto o si apre la risposta
    useEffect(() => {
        const el = thread.current;
        let atEnd = true;
        const onScroll = () => { atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 40; };
        const stay = () => { if (atEnd) el.scrollTop = el.scrollHeight; };
        const sizes = new ResizeObserver(stay);
        sizes.observe(el);
        el.addEventListener('scroll', onScroll);
        el.addEventListener('load', stay, true);
        return () => { sizes.disconnect(); el.removeEventListener('scroll', onScroll); el.removeEventListener('load', stay, true); };
    }, []);

    const current = open ? (state?.items || []).find(i => i.id === open.id && ['draft', ...EDITABLE].includes(i.status)) : drafts[0];
    const visible = entries.filter(e => e.id !== current?.id);
    const waitingDrafts = drafts.filter(d => d.id !== current?.id);

    const create = (template, reply) => {
        if (template?.packageId && !customer.packageType) onUpdateCustomer(customer.id, { packageType: template.packageId });
        const followup = template?.kind === 'followup';
        run('draft', draftFrom({ customer, account: state.account, template, reply: followup ? null : reply, previous: lastSent }), created => edit(created.id));
    };
    const previous = current?.afterId ? (state?.items || []).find(i => i.id === current.afterId) : null;
    const threadId = [...entries].reverse().find(e => e.threadId)?.threadId;
    const known = [customer.email, ...(customer.extraEmails || [])].filter(Boolean);

    return (
        <section className="mb-main" aria-label={`Conversazione con ${customer.name}`}>
            <div className="mb-head">
                <button type="button" className="mb-back" onClick={onBack} aria-label="Torna all'elenco"><ArrowLeft size={18} /></button>
                <div className="mb-who">
                    <button type="button" className="roi-link" onClick={() => onOpenCustomer(customer)} title="Apri la scheda">{customer.name || 'Senza nome'}</button>
                    <span>{known.join(', ') || 'Nessun indirizzo email nella scheda'}</span>
                </div>
                {state?.account.email && threadId && <a className="mb-icon" href={gmailUrl(state.account.email, threadId)} target="_blank" rel="noopener noreferrer" title="Apri in Gmail" aria-label="Apri in Gmail"><ExternalLink size={16} /></a>}
            </div>

            <div className="mb-thread" ref={thread}>
                {!state ? <p className="mb-empty">{error || 'Carico la conversazione…'}</p> : (
                    <>
                        {!visible.length && !waitingDrafts.length && <p className="mb-empty">Nessuna email con {customer.name}.</p>}
                        {[...visible, ...waitingDrafts.map(d => ({ ...d, showSubject: true }))].map(e => (
                            <Bubble key={e.id} entry={e} tz={state.tz} email={state.account.email} customer={customer} run={run} onEdit={edit}
                                onAddAddress={address => onUpdateCustomer(customer.id, known.length ? { extraEmails: [...(customer.extraEmails || []).filter(Boolean), address] } : { email: address })} />
                        ))}
                    </>
                )}
            </div>

            {state && (
                <div className="mb-foot">
                    {actionError && <div className="cm-error" role="alert">{actionError}</div>}
                    {current ? (
                        <MailComposer
                            key={current.id} compact item={current} form={customer} templates={templates} account={state.account} tz={state.tz} now={state.now}
                            baseDate={previous?.sentAt || previous?.sendAt || ''} initialAt={open?.sendAt || ''}
                            onDone={() => { setOpen(null); reload(); notifyMailChanged(); }}
                            onClose={() => { setOpen({ id: '' }); reload(); }}
                            onOpenMail={onOpenAccount}
                        />
                    ) : (
                        <div className="mb-actions">
                            {lastIn && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => create(null, lastIn)}><Reply size={16} /> Rispondi</button>}
                            <button type="button" className={`btn ${lastIn ? 'btn-secondary mb-new' : 'btn-primary'}`} disabled={busy} aria-label={lastIn ? 'Nuovo oggetto' : undefined} onClick={() => create(null, null)}><PenLine size={16} /> <span>{lastIn ? 'Nuovo oggetto' : 'Scrivi'}</span></button>
                            <select className="cm-field cm-pick" value="" disabled={busy} aria-label="Scrivi da un modello" onChange={e => create(templates.find(t => t.id === e.target.value), lastIn)}>
                                <option value="" disabled>Da un modello…</option>
                                {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                            </select>
                        </div>
                    )}
                </div>
            )}
        </section>
    );
}

// ── Elenco delle conversazioni ──

function Row({ row, customer, selected, tz, onSelect }) {
    return (
        <button type="button" className={`mb-row${selected ? ' on' : ''}${row.unread ? ' unread' : ''}`} aria-current={selected} onClick={() => onSelect(customer.id)}>
            <i aria-hidden="true">{initials(customer.name)}</i>
            <b>{customer.name || 'Senza nome'}</b>
            <time>{shortDate(row.at, tz)}</time>
            <span>{row.at ? `${PREFIX[row.dir] || ''}${row.snippet || row.subject || 'Senza testo'}` : customer.email || 'Nessun indirizzo'}</span>
            {row.problems > 0 ? <em className="bad" title="Da controllare"><TriangleAlert size={14} /></em>
                : row.unread > 0 ? <em className="new" aria-label={`${row.unread} da leggere`}>{row.unread}</em>
                    : row.scheduled > 0 ? <em title="Ha un'email in programma"><Clock size={14} /></em>
                        : row.drafts > 0 && <em title="Ha una bozza"><PenLine size={14} /></em>}
        </button>
    );
}

export default function MailInbox({ state, customers, settings, customerId, onSelect, onOpenCustomer, onOpenAccount, onUpdateCustomer }) {
    const [query, setQuery] = useState('');
    const [onlyUnread, setOnlyUnread] = useState(false);
    const [refreshing, setRefreshing] = useState(false);
    const { account, inbox, conversations, tz } = state;
    const byId = useMemo(() => new Map(customers.map(c => [String(c.id), c])), [customers]);

    // Con la casella aperta si guarda più spesso se è arrivato qualcosa
    useEffect(() => {
        if (!account.canRead) return undefined;
        const check = () => { if (!document.hidden) mailCall('sync', {}).then(notifyMailChanged, () => {}); };
        check();
        const timer = setInterval(check, 20000);
        return () => clearInterval(timer);
    }, [account.canRead]);
    const refresh = async () => {
        setRefreshing(true);
        try { await mailCall('sync', { force: true }); } catch { /* l'errore arriva con lo stato della casella */ }
        notifyMailChanged();
        setRefreshing(false);
    };

    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const rows = conversations.map(row => ({ row, customer: byId.get(row.customerId) })).filter(r => r.customer && (!words.length || matches(r.customer, words)));
    const unreadCount = conversations.filter(r => r.unread && byId.has(r.customerId)).length;
    const shown = onlyUnread && !words.length ? rows.filter(r => r.row.unread || String(customerId) === r.row.customerId) : rows;
    const present = new Set(rows.map(r => r.row.customerId));
    // Cercando si trovano anche i clienti a cui non hai ancora scritto
    const others = words.length ? customers.filter(c => !c.archivedAt && !present.has(String(c.id)) && matches(c, words)).slice(0, 20) : [];
    const selected = customerId ? byId.get(String(customerId)) : null;

    return (
        <div className={`mb${selected ? ' reading' : ''}`}>
            <aside className="mb-side">
                <div className="mb-search">
                    <label><Search size={15} aria-hidden="true" /><input type="search" value={query} placeholder="Cerca o scrivi a un cliente" aria-label="Cerca o scrivi a un cliente" onChange={e => setQuery(e.target.value)} /></label>
                    {account.canRead && <button type="button" className={`mb-icon${refreshing || inbox.importing ? ' spin' : ''}`} title="Controlla la posta" aria-label="Controlla la posta" disabled={refreshing} onClick={refresh}><RefreshCw size={16} /></button>}
                </div>
                {unreadCount > 0 && !words.length && (
                    <div className="mb-filter cm-chips">
                        <button type="button" className={`cm-chip${onlyUnread ? '' : ' on'}`} aria-pressed={!onlyUnread} onClick={() => setOnlyUnread(false)}>Tutte</button>
                        <button type="button" className={`cm-chip${onlyUnread ? ' on' : ''}`} aria-pressed={onlyUnread} onClick={() => setOnlyUnread(true)}>Da leggere ({unreadCount})</button>
                    </div>
                )}
                {!account.canRead && (
                    <div className="mb-notice">
                        <b>{account.ready ? 'Ricollega Gmail per ricevere qui le risposte' : account.lost ? 'Google ha scollegato Gmail' : 'Collega Gmail per usare la casella'}</b>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenAccount('account')}><Mail size={14} /> {account.ready || account.lost ? 'Ricollega' : 'Collega'}</button>
                    </div>
                )}
                {inbox.importing > 0 && account.canRead && <p className="mb-note" role="status">Copio le conversazioni passate: {inbox.importing} {inbox.importing === 1 ? 'indirizzo' : 'indirizzi'} da fare.</p>}
                {inbox.error && account.canRead && <p className="mb-note bad" role="alert">{inbox.error}</p>}
                <div className="mb-list">
                    {shown.map(({ row, customer }) => <Row key={row.customerId} row={row} customer={customer} tz={tz} selected={customer === selected} onSelect={onSelect} />)}
                    {others.length > 0 && <h4>Altri clienti</h4>}
                    {others.map(c => <Row key={c.id} row={{ at: '' }} customer={c} tz={tz} selected={c === selected} onSelect={onSelect} />)}
                    {!shown.length && !others.length && <p className="mb-empty">{words.length ? 'Nessun cliente trovato.' : 'Nessuna conversazione. Cerca un cliente qui sopra per scrivergli.'}</p>}
                </div>
            </aside>
            {selected ? (
                <Conversation key={selected.id} customer={selected} settings={settings} onBack={() => onSelect(null)} onOpenCustomer={onOpenCustomer} onOpenAccount={onOpenAccount} onUpdateCustomer={onUpdateCustomer} />
            ) : (
                <section className="mb-main mb-blank"><MessageCircleReply size={30} aria-hidden="true" /><p>Scegli una conversazione</p></section>
            )}
        </div>
    );
}
