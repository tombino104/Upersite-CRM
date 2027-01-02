import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, CircleCheck, Clock, Ellipsis, ExternalLink, FileText, Mail, MessageCircleReply, PenLine, Reply, TriangleAlert, UserPlus } from 'lucide-react';
import ConfirmLink from './ConfirmLink';
import MailComposer from './MailComposer';
import MailMenu from './MailMenu';
import MailText from './MailText';
import QuickQuote from './QuickQuote';
import { SequenceRun, SequenceStart } from './SequenceParts';
import { gmailUrl, mailCall, mailDate, notifyMailChanged, statusText, useMail, useMailSync } from '../utils/mailClient';
import { asksQuote, customerQuote, draftFrom, isMailAddress, needsQuote, onlyQuoteFile, quoteTemplateFor, SIGN_TEMPLATE, templatesOf, withMailValues } from '../utils/mailTemplates';
import { isInPipeline, wonUpdates } from '../utils/leads';
import { quoteReply, signedUpdates } from '../utils/mailAccept';
import { runsOf, sequenceProblem, sequencesOf } from '../utils/sequences';

// Conversazione con un cliente e risposta: la usano la finestra Email e la scheda del cliente (`embedded`).

const EDITABLE = ['held', 'failed', 'stopped'];

// ── Un'email della conversazione ──

function Bubble({ entry, tz, email, customer, items, busy, run, onEdit, onAddAddress, onWon, onSigned, onAskSign }) {
    const received = entry.source === 'gmail';
    const incoming = received && entry.dir === 'in';
    const waiting = !received && entry.status !== 'sent';
    const bad = entry.failed || entry.bounced || ['held', 'failed', 'uncertain'].includes(entry.status);
    const when = received ? mailDate(entry.date, tz) : waiting || entry.bounced ? statusText(entry, tz) : mailDate(entry.sentAt, tz);
    const accepted = incoming && (customer.files || []).some(f => f.acceptedMail === entry.id && f.quoteStatus === 'accepted');
    const answer = incoming && !accepted ? quoteReply(entry, customer, items) : null;
    const mine = String(email || '').toLowerCase();
    const alsoTo = incoming ? (entry.to || []).filter(a => a !== mine) : [];
    const others = incoming ? alsoTo.length > 0 && `Anche a ${alsoTo.join(', ')}` : [received ? (entry.to || []).join(', ') : entry.to, !received && entry.cc && `CC ${entry.cc}`].filter(Boolean).join(' · ').replace(/^(?=.)/, 'A ');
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
            {others && <p className="mb-cc">{others}</p>}
            <MailText text={received ? entry.text : entry.body} quoted={entry.quoted} files={received ? entry.files : entry.attachments} gmail={{ email, threadId: entry.threadId }} />
            {accepted && (
                <p className="mb-accepted"><CircleCheck size={15} aria-hidden="true" /> Preventivo accettato{isInPipeline(customer) && <button type="button" className="btn btn-primary btn-sm" onClick={onWon}>Segna come vinto</button>}</p>
            )}
            {answer && (
                <div className="mb-sign">
                    <span>{answer.hasDocument ? `È il preventivo firmato?${answer.offers.length ? ' Scegli quale proposta ha segnato.' : ''}` : 'Dice che accetta, ma manca il documento firmato.'}</span>
                    {answer.hasDocument ? (answer.offers.length ? answer.offers : ['Sì, è firmato']).map((name, i) => <button key={i} type="button" className="btn btn-secondary btn-sm" onClick={() => onSigned(answer, answer.offers.length ? i : -1, entry)}>{name}</button>)
                        : <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => onAskSign(entry)}>Chiedi la firma</button>}
                </div>
            )}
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

const suggestionName = template => (template.kind === 'followup' ? 'Prepara un sollecito' : template.name);

// action: 'quote' = apre subito l'email con il preventivo (dal calcolatore) · onCustomizeQuote(cliente): apre il calcolatore vero
export default function MailConversation({ customer, settings, embedded = false, action = '', onActionDone, onBack, onOpenCustomer, onOpenAccount, onUpdateCustomer, onCustomizeQuote }) {
    const { state: mail, error, reload } = useMail(customer.id);
    const values = settings?.mailValues;
    const state = useMemo(() => mail && { ...mail, account: withMailValues(mail.account, values) }, [mail, values]);
    const [open, setOpen] = useState(null); // bozza aperta: { id, sendAt } · null = la più recente · { id: '' } = nessuna
    const [actionError, setActionError] = useState('');
    const [busy, setBusy] = useState(false);
    const [starting, setStarting] = useState(null); // sequenza scelta, da confermare
    const [quoting, setQuoting] = useState(null); // preventivo da creare o scegliere: { label, then(cliente aggiornato) }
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
        const items = (state?.items || []).filter(i => i.kind !== 'reply' && !i.gone);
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

    const writing = !!current && !quoting && !starting;
    const alone = writing && !activeRun && !visible.length && !waitingDrafts.length;

    const known = [customer.email, ...(customer.extraEmails || [])].filter(Boolean);
    // who: la scheda con quello che è appena cambiato
    const create = (template, reply, who = customer) => {
        if (asksQuote(template) && !customerQuote(who)) {
            setQuoting({ label: 'Crea e prepara l\'email', then: updated => create(template, reply, updated) });
            return;
        }
        if (template?.packageId && !who.packageType) onUpdateCustomer(customer.id, { packageType: template.packageId });
        const followup = template?.kind === 'followup';
        const waitingFor = asksQuote(template) ? drafts.find(d => isMailAddress(d.to) && !known.some(a => a.toLowerCase() === d.to.toLowerCase()) && (asksQuote(d) || needsQuote(d.attachments)))?.to : '';
        run('draft', draftFrom({ customer: who, account: state.account, template, reply: followup ? null : reply, previous: lastSent, to: waitingFor, docs: settings?.mailDocs }), created => edit(created.id));
    };
    const previous = current?.afterId ? (state?.items || []).find(i => i.id === current.afterId) : null;
    const threadId = [...entries].reverse().find(e => e.threadId)?.threadId;
    const inGmail = state?.account.email && threadId ? gmailUrl(state.account.email, threadId) : '';
    const suggestions = activeRun ? [] : suggestionsFor({ customer, templates, items: state?.items || [], lastIn, lastSent, replied });
    const more = [
        ...(lastIn ? [{ key: 'new', text: 'Nuova email', onPick: () => create(null, null) }, ...suggestions.map(t => ({ key: `s-${t.id}`, text: suggestionName(t), onPick: () => create(t, lastIn) }))] : []),
        ...(lastSent && !replied ? [{ key: 'replied', text: 'Mi ha risposto a voce o su WhatsApp', onPick: () => run('reply', { customerId: customer.id }) }] : []),
        ...(templates.length ? [{ key: 'templates', text: 'Scrivi da un modello' }, ...templates.map(t => ({ key: `t-${t.id}`, text: t.name, onPick: () => create(t, lastIn) }))] : []),
        ...(!activeRun && sequences.length && !customer.archivedAt ? [{ key: 'sequences', text: 'Avvia una sequenza' }, ...sequences.map(q => ({ key: `q-${q.id}`, text: q.name || 'Senza nome', onPick: () => setStarting(q) }))] : []),
    ];
    const writeQuote = () => setQuoting({ label: 'Crea e prepara l\'email', then: updated => create(quoteTemplateFor(updated, templates), lastIn, updated) });
    const writeTo = async to => {
        setBusy(true);
        setActionError('');
        for (let tries = 1; ; tries++) {
            try {
                const created = await mailCall('draft', draftFrom({ customer, account: state.account, to }));
                await reload();
                edit(created.id);
                notifyMailChanged();
                break;
            } catch (e) {
                if (e.status !== 409 || tries > 15) { setActionError(e.message); break; }
                await new Promise(resolve => setTimeout(resolve, 600));
            }
        }
        setBusy(false);
    };
    // Arrivando dal calcolatore il preventivo c'è già: manca solo l'email
    const asked = useRef(action);
    useEffect(() => {
        if (!state || !asked.current) return;
        if (asked.current.startsWith('to:')) {
            const to = asked.current.slice(3);
            asked.current = '';
            onActionDone?.();
            const draft = drafts.find(d => d.to.toLowerCase() === to.toLowerCase());
            if (draft) edit(draft.id);
            else writeTo(to);
            return;
        }
        if (asked.current.startsWith('template:')) {
            const template = templates.find(x => x.id === asked.current.slice(9));
            asked.current = '';
            onActionDone?.();
            if (template) create(template, lastIn);
            return;
        }
        const who = onlyQuoteFile(customer, asked.current.split(':')[1]);
        asked.current = '';
        onActionDone?.();
        create(quoteTemplateFor(who, templates), lastIn, who);
    });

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

            <div className={`mb-thread${alone ? ' away' : ''}`} ref={thread}>
                {!state ? <p className="mb-empty">{error || 'Carico la conversazione…'}</p> : (
                    <>
                        {!visible.length && !waitingDrafts.length && <p className="mb-empty">Nessuna email con {customer.name || 'questo cliente'}.{!known.length && ' Nella scheda manca il suo indirizzo.'}</p>}
                        {[...visible, ...waitingDrafts.map(d => ({ ...d, showSubject: true }))].map(e => (e.kind === 'reply' ? (
                            <p key={e.id} className="mb-mark"><MessageCircleReply size={14} aria-hidden="true" /> Ha risposto, {mailDate(e.createdAt, state.tz)} <ConfirmLink label="Togli" confirm="Togli davvero" onConfirm={() => run('reply/undo', { id: e.id })} /></p>
                        ) : (
                            <Bubble key={e.id} entry={e} tz={state.tz} email={state.account.email} customer={customer} items={state.items} busy={busy} run={run} onEdit={edit}
                                onSigned={(answer, offer, message) => onUpdateCustomer(customer.id, signedUpdates(customer, answer, offer, message))} onAskSign={message => create(SIGN_TEMPLATE, message)} onWon={() => onUpdateCustomer(customer.id, wonUpdates())}
                                onAddAddress={address => onUpdateCustomer(customer.id, known.length ? { extraEmails: [...(customer.extraEmails || []).filter(Boolean), address] } : { email: address })} />
                        )))}
                    </>
                )}
            </div>

            {state && (
                <div className={`mb-foot${writing ? ' writing' : ''}${alone ? ' alone' : ''}`}>
                    {actionError && <div className="cm-error" role="alert">{actionError}</div>}
                    {activeRun && !starting && !quoting && <SequenceRun key={activeRun.id} run={activeRun} tz={state.tz} onEdit={mail => run('cancel', { id: mail.id }, () => edit(mail.id, mail.sendAt))} />}
                    {quoting ? (
                        <QuickQuote customer={customer} settings={settings} label={quoting.label} onUpdateCustomer={onUpdateCustomer} onCustomize={onCustomizeQuote}
                            onCancel={() => setQuoting(null)} onReady={updated => { setQuoting(null); quoting.then(updated); }} />
                    ) : starting ? (
                        <SequenceStart sequence={starting} customer={customer} state={state} onOpenAccount={onOpenAccount} onNeedQuote={() => setQuoting({ label: 'Crea', then: () => {} })} onCancel={() => setStarting(null)} onStarted={() => { setStarting(null); setOpen({ id: '' }); reload(); }} />
                    ) : current ? (
                        <MailComposer
                            key={current.id} item={current} form={customer} templates={templates} account={state.account} tz={state.tz} now={state.now}
                            baseDate={previous?.sentAt || previous?.sendAt || ''} initialAt={open?.sendAt || ''}
                            previous={previous} docs={settings?.mailDocs}
                            people={lastIn ? [lastIn.from.address, ...(lastIn.to || [])] : []}
                            onDone={() => { setOpen(null); reload(); notifyMailChanged(); }}
                            onClose={() => { setOpen({ id: '' }); reload(); }}
                            onOpenMail={onOpenAccount}
                            onNeedQuote={() => setQuoting({ label: 'Crea', then: () => {} })}
                        />
                    ) : (
                        <div className="mb-actions">
                            {lastIn ? <button type="button" className="btn btn-primary" disabled={busy} onClick={() => create(null, lastIn)}><Reply size={16} /> Rispondi</button>
                                : <button type="button" className="btn btn-primary" disabled={busy} onClick={() => create(null, null)}><PenLine size={16} /> Scrivi</button>}
                            {!lastIn && suggestions.length === 1 && <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => create(suggestions[0], null)}>{suggestionName(suggestions[0])}</button>}
                            <button type="button" className="btn btn-secondary" disabled={busy} title="Crea o scegli il preventivo e prepara l'email" onClick={writeQuote}><FileText size={16} /> Preventivo</button>
                            <MailMenu icon={Ellipsis} label="Altro" text items={more} disabled={busy} />
                            {embedded && inGmail && <a className="mb-icon mb-gmail" href={inGmail} target="_blank" rel="noopener noreferrer" title="Apri in Gmail" aria-label="Apri in Gmail"><ExternalLink size={16} /></a>}
                        </div>
                    )}
                </div>
            )}
        </section>
    );
}
