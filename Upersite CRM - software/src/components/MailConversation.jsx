import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Clock, ExternalLink, Mail, MessageCircleReply, PenLine, Reply, TriangleAlert, UserPlus } from 'lucide-react';
import ConfirmLink from './ConfirmLink';
import MailComposer from './MailComposer';
import MailText from './MailText';
import { SequenceRun, SequenceStart } from './SequenceParts';
import { gmailUrl, mailCall, mailDate, notifyMailChanged, statusText, useMail, useMailSync } from '../utils/mailClient';
import { draftFrom, templatesOf } from '../utils/mailTemplates';
import { runsOf, sequenceProblem, sequencesOf } from '../utils/sequences';

// Conversazione con un cliente e risposta: la usano la finestra Email e la scheda del cliente (`embedded`).

const EDITABLE = ['held', 'failed', 'stopped'];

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

// Cosa conviene mandare adesso: il brief se non è mai partito, poi un sollecito se non risponde
function suggestionsFor({ customer, templates, items, lastIn, lastSent, replied }) {
    const mails = items.filter(i => i.kind !== 'reply');
    if (!lastSent && !lastIn && !mails.some(i => i.kind === 'brief')) {
        const briefs = templates.filter(t => t.kind === 'brief');
        const own = briefs.find(t => t.packageId === customer.packageType);
        return own ? [own] : briefs;
    }
    const followup = templates.find(t => t.kind === 'followup');
    const waiting = mails.some(i => i.kind === 'followup' && i.status !== 'sent');
    return lastSent && !replied && followup && !waiting ? [followup] : [];
}

export default function MailConversation({ customer, settings, embedded = false, onBack, onOpenCustomer, onOpenAccount, onUpdateCustomer }) {
    const { state, error, reload } = useMail(customer.id);
    const [open, setOpen] = useState(null); // bozza aperta: { id, sendAt } · null = la più recente · { id: '' } = nessuna
    const [actionError, setActionError] = useState('');
    const [busy, setBusy] = useState(false);
    const [starting, setStarting] = useState(null); // sequenza scelta, da confermare
    const thread = useRef(null);
    const templates = useMemo(() => templatesOf(settings), [settings]);
    const sequences = useMemo(() => sequencesOf(settings).filter(s => !sequenceProblem(s)), [settings]);
    const activeRun = useMemo(() => runsOf(state?.items || []).find(r => r.status === 'active'), [state]);
    useMailSync(embedded && state?.account.canRead); // nella finestra Email ci pensa già l'elenco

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

    const { entries, drafts, lastIn, lastSent, replied } = useMemo(() => {
        const items = (state?.items || []).filter(i => i.kind !== 'reply');
        const marks = (state?.items || []).filter(i => i.kind === 'reply');
        const at = e => e.date || e.sentAt || e.sendAt || (e.kind === 'reply' ? e.createdAt : e.updatedAt);
        const list = [...(state?.messages || []).map(m => ({ ...m, source: 'gmail' })), ...items.filter(i => i.status !== 'draft' && !(i.seq && ['scheduled', 'stopped'].includes(i.status))), ...marks].sort((a, b) => at(a).localeCompare(at(b)));
        // L'oggetto si ripete solo quando cambia
        const plain = s => String(s || '').replace(/^((re|r|fwd?|i)\s*:\s*)+/i, '').trim().toLowerCase();
        const shown = list.map((e, i) => ({ ...e, showSubject: i === 0 || plain(e.subject) !== plain(list[i - 1].subject) }));
        const lastIn = [...(state?.messages || [])].reverse().find(m => m.dir === 'in' && !m.failed);
        const lastSent = items.filter(i => i.status === 'sent').sort((a, b) => a.sentAt.localeCompare(b.sentAt)).at(-1);
        return {
            entries: shown,
            drafts: items.filter(i => i.status === 'draft').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
            lastIn, lastSent,
            replied: !!lastSent && (marks.some(m => m.createdAt > lastSent.sentAt) || (state?.messages || []).some(m => m.dir === 'in' && !m.failed && !m.auto && m.date > lastSent.sentAt)),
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
    const inGmail = state?.account.email && threadId ? gmailUrl(state.account.email, threadId) : '';
    const suggestions = activeRun ? [] : suggestionsFor({ customer, templates, items: state?.items || [], lastIn, lastSent, replied });
    const known = [customer.email, ...(customer.extraEmails || [])].filter(Boolean);

    return (
        <section className={`mb-main${embedded ? ' embedded' : ''}`} aria-label={`Conversazione con ${customer.name}`}>
            {embedded ? (state && !state.account.canRead && (
                <div className="mb-notice mb-top">
                    <b>{state.account.ready ? 'Ricollega Gmail per ricevere qui le risposte.' : state.account.lost ? 'Google ha scollegato Gmail.' : 'Collega Gmail per scrivere e ricevere da qui. Intanto puoi preparare le bozze.'}</b>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenAccount('account')}><Mail size={14} /> {state.account.ready || state.account.lost ? 'Ricollega' : 'Collega'}</button>
                </div>
            )) : (
                <div className="mb-head">
                    <button type="button" className="mb-back" onClick={onBack} aria-label="Torna all'elenco"><ArrowLeft size={18} /></button>
                    <div className="mb-who">
                        <button type="button" className="roi-link" onClick={() => onOpenCustomer(customer)} title="Apri la scheda">{customer.name || 'Senza nome'}</button>
                        <span>{known.join(', ') || 'Nessun indirizzo email nella scheda'}</span>
                    </div>
                    {inGmail && <a className="mb-icon" href={inGmail} target="_blank" rel="noopener noreferrer" title="Apri in Gmail" aria-label="Apri in Gmail"><ExternalLink size={16} /></a>}
                </div>
            )}

            <div className="mb-thread" ref={thread}>
                {!state ? <p className="mb-empty">{error || 'Carico la conversazione…'}</p> : (
                    <>
                        {!visible.length && !waitingDrafts.length && <p className="mb-empty">Nessuna email con {customer.name || 'questo cliente'}.{!known.length && ' Nella scheda manca il suo indirizzo.'}</p>}
                        {[...visible, ...waitingDrafts.map(d => ({ ...d, showSubject: true }))].map(e => (e.kind === 'reply' ? (
                            <p key={e.id} className="mb-mark"><MessageCircleReply size={14} aria-hidden="true" /> Ha risposto, {mailDate(e.createdAt, state.tz)} <ConfirmLink label="Togli" confirm="Togli davvero" onConfirm={() => run('reply/undo', { id: e.id })} /></p>
                        ) : (
                            <Bubble key={e.id} entry={e} tz={state.tz} email={state.account.email} customer={customer} run={run} onEdit={edit}
                                onAddAddress={address => onUpdateCustomer(customer.id, known.length ? { extraEmails: [...(customer.extraEmails || []).filter(Boolean), address] } : { email: address })} />
                        )))}
                    </>
                )}
            </div>

            {state && (
                <div className="mb-foot">
                    {actionError && <div className="cm-error" role="alert">{actionError}</div>}
                    {activeRun && !starting && <SequenceRun key={activeRun.id} run={activeRun} tz={state.tz} onEdit={mail => run('cancel', { id: mail.id }, () => edit(mail.id, mail.sendAt))} />}
                    {starting ? (
                        <SequenceStart sequence={starting} customer={customer} state={state} onOpenAccount={onOpenAccount} onCancel={() => setStarting(null)} onStarted={() => { setStarting(null); setOpen({ id: '' }); reload(); }} />
                    ) : current ? (
                        <MailComposer
                            key={current.id} item={current} form={customer} templates={templates} account={state.account} tz={state.tz} now={state.now}
                            baseDate={previous?.sentAt || previous?.sendAt || ''} initialAt={open?.sendAt || ''}
                            onDone={() => { setOpen(null); reload(); notifyMailChanged(); }}
                            onClose={() => { setOpen({ id: '' }); reload(); }}
                            onOpenMail={onOpenAccount}
                        />
                    ) : (
                        <div className="mb-actions">
                            {lastIn && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => create(null, lastIn)}><Reply size={16} /> Rispondi</button>}
                            {suggestions.map((t, i) => <button key={t.id} type="button" className={`btn ${lastIn || i ? 'btn-secondary' : 'btn-primary'}`} disabled={busy} onClick={() => create(t, lastIn)}>{t.kind === 'followup' ? 'Prepara un sollecito' : t.name}</button>)}
                            <button type="button" className={`btn ${lastIn ? 'btn-secondary mb-new' : suggestions.length ? 'btn-secondary' : 'btn-primary'}`} disabled={busy} aria-label={lastIn ? 'Nuovo oggetto' : undefined} onClick={() => create(null, null)}><PenLine size={16} /> <span>{lastIn ? 'Nuovo oggetto' : 'Scrivi'}</span></button>
                            <select className="cm-field cm-pick" value="" disabled={busy} aria-label="Scrivi da un modello" onChange={e => create(templates.find(t => t.id === e.target.value), lastIn)}>
                                <option value="" disabled>Da un modello…</option>
                                {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                            </select>
                            {!activeRun && sequences.length > 0 && !customer.archivedAt && (
                                <select className="cm-field cm-pick" value="" disabled={busy} aria-label="Avvia una sequenza" onChange={e => setStarting(sequences.find(s => s.id === e.target.value))}>
                                    <option value="" disabled>Avvia sequenza…</option>
                                    {sequences.map(s => <option key={s.id} value={s.id}>{s.name || 'Senza nome'}</option>)}
                                </select>
                            )}
                            {lastSent && !replied && <button type="button" className="cm-link muted" disabled={busy} title="Ti ha risposto a voce o su WhatsApp: i solleciti si fermano" onClick={() => run('reply', { customerId: customer.id })}>Segna che ha risposto</button>}
                            {embedded && inGmail && <a className="mb-icon mb-gmail" href={inGmail} target="_blank" rel="noopener noreferrer" title="Apri in Gmail" aria-label="Apri in Gmail"><ExternalLink size={16} /></a>}
                        </div>
                    )}
                </div>
            )}
        </section>
    );
}
