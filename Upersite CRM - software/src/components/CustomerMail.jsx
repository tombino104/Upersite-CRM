import { useMemo, useState } from 'react';
import { Check, Clock, FileText, Inbox, Lightbulb, Mail, MailQuestionMark, MessageCircleReply, Pause, Plus, Reply, Send, TriangleAlert } from 'lucide-react';
import MAIL_CSS from './mailCss';
import ConfirmLink from './ConfirmLink';
import Composer from './MailComposer';
import MailText from './MailText';
import { mailCall, useMail, notifyMailChanged, mailDate, statusText, draftFrom } from '../utils/mailClient';
import { MAIL_PACKAGES, templatesOf } from '../utils/mailTemplates';

// Email di un cliente: linea del tempo (inviate, ricevute, programmate, da rivedere) e preparazione della prossima.
// Le email vivono sul server: qui non passano dal pulsante "Salva" della scheda.

const EDITABLE = ['draft', 'held', 'failed', 'stopped'];

// ── Un passo della linea del tempo ──

const LOOK = {
    sent: { Icon: Check, tone: 'done' },
    scheduled: { Icon: Clock, tone: 'wait' },
    sending: { Icon: Send, tone: 'wait' },
    held: { Icon: TriangleAlert, tone: 'bad' },
    failed: { Icon: TriangleAlert, tone: 'bad' },
    uncertain: { Icon: MailQuestionMark, tone: 'bad' },
    stopped: { Icon: Pause, tone: '' },
    draft: { Icon: FileText, tone: '' },
    reply: { Icon: MessageCircleReply, tone: 'done' },
};

function Step({ item, tz, run, onEdit }) {
    const [open, setOpen] = useState(false);
    const { Icon: StatusIcon, tone } = item.bounced ? LOOK.failed : LOOK[item.status] || LOOK.draft;
    const Icon = item.status === 'draft' && item.kind === 'brief' ? Lightbulb : StatusIcon;
    const isReply = item.kind === 'reply';
    return (
        <div className="cm-step">
            <div className="cm-rail"><div className={`cm-dot ${tone}`}><Icon size={17} aria-hidden="true" /></div></div>
            <div className="cm-content">
                <div className="cm-title">{isReply ? 'Il cliente ha risposto' : item.templateName || item.subject || 'Email'} <small>{statusText(item, tz)}</small></div>
                {!isReply && <div className="cm-sub">{item.to || 'Nessun destinatario'}{item.templateName && item.subject ? ` · ${item.subject}` : ''}</div>}
                {item.error && <div className="cm-sub bad">{item.error}{item.retryAt ? ` Riprovo ${mailDate(item.retryAt, tz)}.` : ''}</div>}
                {open && <div className="cm-read"><b>{item.subject}</b><MailText text={item.body} files={item.attachments} /></div>}
                <div className="cm-row">
                    {item.status === 'scheduled' && item.quick && <button type="button" className="btn btn-secondary btn-sm" onClick={() => run('cancel', { id: item.id }, () => onEdit(item.id))}>Annulla invio</button>}
                    {item.status === 'scheduled' && !item.quick && <button type="button" className="btn btn-secondary btn-sm" onClick={() => run('cancel', { id: item.id }, () => onEdit(item.id, item.sendAt))}>Modifica</button>}
                    {EDITABLE.includes(item.status) && <button type="button" className="btn btn-secondary btn-sm" onClick={() => onEdit(item.id)}>{item.status === 'draft' ? 'Apri' : 'Rivedi e invia'}</button>}
                    {item.status === 'uncertain' && (
                        <>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => run('resolve', { id: item.id, sent: true })}>È partita</button>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => run('resolve', { id: item.id, sent: false }, () => onEdit(item.id))}>Non è partita</button>
                        </>
                    )}
                    {!isReply && item.status !== 'draft' && <button type="button" className="cm-link" aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? 'Nascondi' : 'Leggi'}</button>}
                    {isReply
                        ? <ConfirmLink label="Togli" confirm="Togli davvero" onConfirm={() => run('reply/undo', { id: item.id })} />
                        : !['sending', 'scheduled'].includes(item.status) && <ConfirmLink label="Elimina" confirm={item.status === 'sent' ? 'Togli dallo storico' : 'Elimina davvero'} onConfirm={() => run('delete', { id: item.id })} />}
                </div>
            </div>
        </div>
    );
}

// ── Un'email ricevuta, o scritta da Gmail ──

function MessageStep({ message, tz, email, last, onReply }) {
    const [open, setOpen] = useState(last);
    const incoming = message.dir === 'in';
    return (
        <div className="cm-step">
            <div className="cm-rail"><div className={`cm-dot ${message.failed ? 'bad' : 'done'}`}>{message.failed ? <TriangleAlert size={17} aria-hidden="true" /> : incoming ? <MessageCircleReply size={17} aria-hidden="true" /> : <Check size={17} aria-hidden="true" />}</div></div>
            <div className="cm-content">
                <div className="cm-title">{message.failed ? 'Email non consegnata' : incoming ? (message.auto ? 'Risposta automatica' : 'Il cliente ha scritto') : message.subject || 'Email'} <small>{mailDate(message.date, tz)}{incoming ? '' : ', da Gmail'}</small></div>
                <div className="cm-sub">{incoming ? message.from.address : message.to[0]}{incoming && message.subject ? ` · ${message.subject}` : ''}</div>
                {open && <div className="cm-read"><MailText text={message.text} quoted={message.quoted} files={message.files} gmail={{ email, threadId: message.threadId }} /></div>}
                <div className="cm-row">
                    {incoming && last && !message.failed && <button type="button" className="btn btn-primary btn-sm" onClick={onReply}><Reply size={15} /> Rispondi</button>}
                    <button type="button" className="cm-link" aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? 'Nascondi' : 'Leggi'}</button>
                </div>
            </div>
        </div>
    );
}

// ── Scheda "Email" del cliente ──

export default function CustomerMail({ form, isNew, settings, onSetPackage, onOpenMail }) {
    const { state, error, reload } = useMail(isNew ? '' : form.id);
    const [openId, setOpenId] = useState(null);
    const [openAt, setOpenAt] = useState(''); // orario che aveva l'email aperta, se era programmata
    const edit = (id, sendAt = '') => { setOpenAt(sendAt); setOpenId(id); };
    const [actionError, setActionError] = useState('');
    const [busy, setBusy] = useState(false);
    const templates = useMemo(() => templatesOf(settings), [settings]);

    const run = async (route, body, after) => {
        setBusy(true);
        setActionError('');
        try {
            const result = await mailCall(route, body);
            await reload();
            after?.(result);
            notifyMailChanged();
        } catch (e) {
            setActionError(e.message);
            reload();
        } finally { setBusy(false); }
    };

    if (isNew) return <div className="cm"><style>{MAIL_CSS}</style><p className="cm-sub">Salva prima la scheda: poi da qui potrai scrivere al cliente.</p></div>;
    if (!state) return <div className="cm"><style>{MAIL_CSS}</style><p className="cm-sub">{error || 'Carico le email…'}</p></div>;

    const { account, tz, now, messages } = state;
    const at = i => i.date || i.sentAt || i.sendAt || i.createdAt;
    const steps = [...state.items, ...messages.map(m => ({ ...m, received: true }))].sort((a, b) =>
        // Le bozze stanno in fondo: sono il prossimo passo
        (a.status === 'draft') - (b.status === 'draft') || at(a).localeCompare(at(b)));
    const mails = steps.filter(i => !i.received && i.kind !== 'reply');
    const lastOut = [...mails].reverse().find(i => (i.status === 'sent' && !i.bounced) || (i.status === 'scheduled' && !i.quick));
    const lastSent = [...mails].reverse().find(i => i.status === 'sent');
    const lastIn = [...messages].reverse().find(m => m.dir === 'in' && !m.failed && !m.auto);
    const lastMessage = messages.at(-1);
    const replied = !!lastSent && (steps.some(i => i.kind === 'reply' && i.createdAt > lastSent.sentAt) || (!!lastIn && lastIn.date > lastSent.sentAt));

    const create = (template, previous, reply) => {
        const packageId = template?.packageId || '';
        // Il pacchetto scelto qui entra nella scheda, se non c'era
        if (packageId && !form.packageType) onSetPackage?.(packageId);
        run('draft', draftFrom({ customer: form, account, template, previous, reply }), created => edit(created.id));
    };

    const briefOf = id => templates.find(t => t.kind === 'brief' && t.packageId === id);
    const briefs = Object.keys(MAIL_PACKAGES).map(briefOf).filter(Boolean);
    const followup = templates.find(t => t.kind === 'followup');
    const ownBrief = briefOf(form.packageType);
    // Se un brief o un sollecito c'è già, anche solo in bozza, non se ne propone un altro
    const hasBrief = mails.some(i => i.kind === 'brief');
    const followupWaiting = mails.some(i => i.kind === 'followup' && i.status !== 'sent');
    const suggested = [
        ...(lastOut && followup && !replied && !followupWaiting ? [{ template: followup, label: 'Prepara un sollecito' }] : []),
        ...(hasBrief ? [] : ownBrief ? [{ template: ownBrief, label: `Manda ${ownBrief.name}` }] : briefs.map(t => ({ template: t, label: t.name }))),
    ];

    return (
        <div className="cm">
            <style>{MAIL_CSS}</style>
            {account.ready && !account.canRead && (
                <div className="cm-banner">
                    <Inbox size={18} aria-hidden="true" />
                    <span>Per ricevere qui le risposte ricollega Gmail: serve un permesso in più.</span>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => onOpenMail('account')}>Ricollega</button>
                </div>
            )}
            {!account.ready && (
                <div className="cm-banner">
                    <Mail size={18} aria-hidden="true" />
                    <span>{account.lost ? 'Google ha scollegato Gmail: finché non lo ricolleghi non parte niente.' : 'Per inviare collega Gmail. Intanto puoi preparare le bozze.'}</span>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenMail('account')}>{account.lost ? 'Ricollega' : 'Collega'}</button>
                </div>
            )}

            {steps.map(item => {
                if (item.received) return <MessageStep key={item.id} message={item} tz={tz} email={account.email} last={item.id === lastMessage?.id && item.dir === 'in'} onReply={() => create(null, null, item)} />;
                if (item.id !== openId || !EDITABLE.includes(item.status)) return <Step key={item.id} item={item} tz={tz} run={run} onEdit={edit} />;
                const previous = mails.find(i => i.id === item.afterId);
                return (
                    <div key={item.id} className="cm-step composing">
                        <div className="cm-rail"><div className="cm-dot wait">{item.kind === 'brief' ? <Lightbulb size={17} /> : <FileText size={17} />}</div></div>
                        <div className="cm-content" style={{ paddingTop: 0 }}>
                            <Composer
                                item={item} form={form} templates={templates} account={account} tz={tz} now={now}
                                baseDate={previous?.sentAt || previous?.sendAt || ''}
                                initialAt={openAt}
                                onDone={() => { setOpenId(null); reload(); notifyMailChanged(); }}
                                onClose={() => { setOpenId(null); reload(); }}
                                onOpenMail={onOpenMail}
                            />
                        </div>
                    </div>
                );
            })}

            <div className="cm-step last">
                <div className="cm-rail"><div className="cm-dot"><Plus size={18} aria-hidden="true" /></div></div>
                <div className="cm-content">
                    <div className="cm-title">{mails.length ? 'Passo successivo' : 'Prima email'}</div>
                    {!form.packageType && !hasBrief && briefs.length > 0 && <div className="cm-sub">Nella scheda non c'è un pacchetto: scegli il brief da mandare.</div>}
                    <div className="cm-row">
                        {suggested.map((s, i) => (
                            <button key={s.template.id} type="button" disabled={busy} className={`btn btn-sm ${i === 0 && !openId && (ownBrief || lastOut) ? 'btn-primary' : 'btn-secondary'}`} onClick={() => create(s.template, lastOut)}>{s.label}</button>
                        ))}
                        <select className="cm-field" style={{ width: 'auto', height: 34 }} value="" disabled={busy} aria-label="Scegli un altro modello" onChange={e => create(templates.find(t => t.id === e.target.value), lastOut)}>
                            <option value="" disabled>Altra email…</option>
                            {templates.filter(t => !suggested.some(s => s.template.id === t.id)).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                            <option value="empty">Email vuota</option>
                        </select>
                        {(messages.length > 0 || account.canRead) && <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenMail('inbox', form.id)}><Inbox size={15} /> Apri nella posta</button>}
                        {lastSent && !replied && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => run('reply', { customerId: form.id })}><MessageCircleReply size={15} /> Ha risposto</button>}
                    </div>
                    {(actionError || error) && <div className="cm-error" role="alert">{actionError || error}</div>}
                </div>
            </div>
        </div>
    );
}
