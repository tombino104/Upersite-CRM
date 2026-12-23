import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Clock, FileText, Lightbulb, Mail, MailQuestionMark, MessageCircleReply, Pause, Plus, Send, TriangleAlert, Upload, X } from 'lucide-react';
import MAIL_CSS from './mailCss';
import { mailCall, useMail, notifyMailChanged, mailDate, clockLabel } from '../utils/mailClient';
import { MAIL_PACKAGES, templatesOf, fillTemplate, unfilledFields, clockAfterDays, toServerClock, isMailAddress } from '../utils/mailTemplates';
import { uploadQuote } from '../utils/storage';

// Email di un cliente: linea del tempo (inviate, programmate, da rivedere) e preparazione della prossima.
// Le email vivono sul server: qui non passano dal pulsante "Salva" della scheda.

const EDITABLE = ['draft', 'held', 'failed', 'stopped'];
const FOLLOWUP_DAYS = 5;

// Un secondo clic conferma: niente finestre da chiudere
function ConfirmLink({ label, confirm, onConfirm }) {
    const [ask, setAsk] = useState(false);
    useEffect(() => {
        if (!ask) return undefined;
        const timer = setTimeout(() => setAsk(false), 4000);
        return () => clearTimeout(timer);
    }, [ask]);
    return (
        <button type="button" className="cm-link muted" onClick={() => { if (ask) { setAsk(false); onConfirm(); } else setAsk(true); }}>
            {ask ? confirm : label}
        </button>
    );
}

// ── Preparazione di un'email ──

function Composer({ item, form, templates, account, tz, now, baseDate, initialAt, onDone, onClose, onOpenMail }) {
    const [fields, setFields] = useState(() => ({
        to: item.to, subject: item.subject, body: item.body, attachments: item.attachments || [],
        templateId: item.templateId, templateName: item.templateName, kind: item.kind, packageId: item.packageId, stopOnReply: !!item.stopOnReply,
    }));
    const isFollowup = !!baseDate && fields.kind === 'followup';
    // Le scelte partono dalla data dell'email precedente; se è già passata, da oggi
    const dayChoices = useMemo(() => {
        const today = clockAfterDays(now, 0, tz);
        const after = days => {
            const clock = clockAfterDays(isFollowup ? baseDate : now, days, tz);
            return clock > today ? clock : clockAfterDays(now, days, tz);
        };
        return (isFollowup ? [3, FOLLOWUP_DAYS, 7] : [1, 3, 5]).map(days => ({
            clock: after(days), label: isFollowup ? `${days} giorni dopo` : days === 1 ? 'Domani' : `Tra ${days} giorni`,
        }));
    }, [isFollowup, baseDate, now, tz]);
    // Un'email tolta dalla programmazione per modificarla tiene il suo orario
    const [when, setWhen] = useState(() => {
        if (initialAt && initialAt > now) return toServerClock(initialAt, tz);
        return isFollowup && item.status === 'draft' ? dayChoices[1].clock : '';
    });
    const [custom, setCustom] = useState(() => !!when && !dayChoices.some(c => c.clock === when));
    const [saved, setSaved] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [askReplace, setAskReplace] = useState(null);
    const fileInput = useRef(null);

    const data = useMemo(() => ({ customer: form, packageId: fields.packageId, signature: account.signature }), [form, fields.packageId, account.signature]);
    // I campi [tra parentesi] si riempiono appena il dato c'è, anche se lo aggiungi dopo
    const subject = fillTemplate(fields.subject, data);
    const body = fillTemplate(fields.body, data);
    const missing = unfilledFields(subject, body);

    // ── Salvataggio automatico della bozza ──
    const latest = useRef(null);
    const pending = useRef(null); // timer del salvataggio in attesa
    const inFlight = useRef(Promise.resolve());
    useEffect(() => { latest.current = { id: item.id, ...fields, subject, body }; });

    const flush = useCallback((options) => {
        if (pending.current) {
            clearTimeout(pending.current);
            pending.current = null;
            const payload = latest.current;
            inFlight.current = inFlight.current.catch(() => {}).then(() => mailCall('draft', payload, options));
        }
        return inFlight.current;
    }, []);
    const change = changes => {
        setFields(prev => ({ ...prev, ...changes }));
        setSaved(false);
        setError('');
        clearTimeout(pending.current);
        pending.current = setTimeout(() => { flush().then(() => setSaved(true), e => setError(`Bozza non salvata: ${e.message}`)); }, 700);
    };
    // Chiudendo la scheda l'ultima modifica si salva comunque
    useEffect(() => () => { if (pending.current) flush({ keepalive: true }).then(notifyMailChanged, () => {}); }, [flush]);

    // ── Modello e pacchetto ──
    const current = templates.find(t => t.id === fields.templateId);
    const untouched = !current
        ? !body.trim()
        : subject === fillTemplate(current.subject, data) && body === fillTemplate(current.body, data);
    const applyTemplate = template => {
        setAskReplace(null);
        change({
            subject: template.subject, body: template.body, attachments: template.attachments || [],
            templateId: template.id, templateName: template.name, kind: template.kind, packageId: template.packageId || '',
        });
    };
    const chooseTemplate = template => {
        if (!template || template.id === fields.templateId) return;
        if (untouched) applyTemplate(template);
        else setAskReplace(template);
    };
    const briefs = Object.keys(MAIL_PACKAGES).map(id => templates.find(t => t.kind === 'brief' && t.packageId === id)).filter(Boolean);

    // ── Allegati ──
    const customerFiles = (form.files || []).filter(f => f.storedPath && !fields.attachments.some(a => a.path === f.storedPath));
    const upload = async file => {
        if (!file) return;
        setBusy(true);
        setError('');
        try {
            const path = await uploadQuote(file, file.name, form.name);
            change({ attachments: [...fields.attachments, { name: file.name, path }] });
        } catch (e) { setError(e.message); } finally { setBusy(false); }
    };

    const addresses = [form.email, ...(form.extraEmails || [])].map(m => String(m || '').trim()).filter(isMailAddress);
    const ready = account.ready && isMailAddress(fields.to.trim()) && subject.trim() && body.trim() && !missing.length;

    const submit = async () => {
        setBusy(true);
        setError('');
        try {
            await flush();
            // Il testo salvato deve essere quello che si vede (con i campi appena riempiti)
            await mailCall('draft', { ...latest.current });
            if (when) await mailCall('schedule', { id: item.id, at: when });
            else await mailCall('send', { id: item.id });
            onDone();
        } catch (e) {
            setError(e.message);
            setBusy(false);
        }
    };
    const remove = async () => {
        clearTimeout(pending.current);
        pending.current = null;
        try { await inFlight.current.catch(() => {}); await mailCall('delete', { id: item.id }); onDone(); } catch (e) { setError(e.message); }
    };

    return (
        <div className="cm-compose">
            <div className="cm-track" aria-hidden="true">
                <div className={current ? 'on' : ''}><i><Check size={15} /></i>Modello</div>
                <hr className={current ? 'on' : ''} />
                <div className={body.trim() && !missing.length ? 'on' : ''}><i><FileText size={15} /></i>Testo</div>
                <hr className={ready ? 'on' : ''} />
                <div className={ready ? 'on' : ''}><i><Send size={14} /></i>Invio</div>
            </div>

            {fields.kind === 'brief' && briefs.length > 0 ? (
                <div className="cm-chips" role="group" aria-label="Pacchetto">
                    {briefs.map(t => (
                        <button key={t.id} type="button" className={`cm-chip${t.id === fields.templateId ? ' on' : ''}`} aria-pressed={t.id === fields.templateId} onClick={() => chooseTemplate(t)}>
                            {MAIL_PACKAGES[t.packageId].label}
                        </button>
                    ))}
                </div>
            ) : (
                <select className="cm-field" aria-label="Modello" value={current ? fields.templateId : ''} onChange={e => chooseTemplate(templates.find(t => t.id === e.target.value))}>
                    <option value="" disabled>Nessun modello</option>
                    {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
            )}
            {askReplace && (
                <div className="cm-missing" role="alert">
                    Hai modificato il testo: passando a «{askReplace.name}» lo perdi.
                    <div className="cm-row">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => applyTemplate(askReplace)}>Sostituisci</button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAskReplace(null)}>Tieni il mio testo</button>
                    </div>
                </div>
            )}

            <label className="cm-label" htmlFor={`to-${item.id}`}>A</label>
            <input id={`to-${item.id}`} className="cm-field" type="email" list={`to-list-${item.id}`} value={fields.to} placeholder="nome@azienda.it" onChange={e => change({ to: e.target.value })} />
            <datalist id={`to-list-${item.id}`}>{addresses.map(a => <option key={a} value={a} />)}</datalist>

            <label className="cm-label" htmlFor={`subject-${item.id}`}>Oggetto</label>
            <input id={`subject-${item.id}`} className="cm-field" value={subject} onChange={e => change({ subject: e.target.value })} />

            <label className="cm-label" htmlFor={`body-${item.id}`}>Testo</label>
            <textarea id={`body-${item.id}`} className="cm-field" rows={10} value={body} onChange={e => change({ body: e.target.value })} />

            {missing.length > 0 && (
                <div className="cm-missing" role="status">
                    {missing.map(m => (
                        <div key={m.id}>
                            Manca <b>{m.token}</b>{m.where ? `: aggiungilo ${m.where}, oppure scrivilo o toglilo dal testo.` : ': scrivilo o toglilo dal testo.'}{' '}
                            {m.id === 'firma' && <button type="button" className="cm-link" onClick={() => onOpenMail('account')}>Imposta la firma</button>}
                        </div>
                    ))}
                </div>
            )}

            <div className="cm-files">
                {fields.attachments.map(a => (
                    <span key={a.path} className="cm-file">
                        <span title={a.name}>{a.name}</span>
                        <button type="button" aria-label={`Togli ${a.name}`} onClick={() => change({ attachments: fields.attachments.filter(x => x.path !== a.path) })}><X size={14} /></button>
                    </span>
                ))}
                {customerFiles.length > 0 && (
                    <select className="cm-field" value="" aria-label="Allega un file della scheda" onChange={e => {
                        const file = customerFiles.find(f => f.storedPath === e.target.value);
                        if (file) change({ attachments: [...fields.attachments, { name: file.name, path: file.storedPath }] });
                    }}>
                        <option value="">Allega dalla scheda…</option>
                        {customerFiles.map(f => <option key={f.storedPath} value={f.storedPath}>{f.name}</option>)}
                    </select>
                )}
                <button type="button" className="cm-link" disabled={busy} onClick={() => fileInput.current?.click()}><Upload size={13} style={{ verticalAlign: '-2px' }} /> Carica PDF o DOCX</button>
                <input ref={fileInput} type="file" accept=".pdf,.docx" hidden onChange={e => { upload(e.target.files?.[0]); e.target.value = ''; }} />
            </div>

            <span className="cm-label">Quando</span>
            <div className="cm-chips" role="group" aria-label="Quando inviarla">
                <button type="button" className={`cm-chip${!when && !custom ? ' on' : ''}`} onClick={() => { setWhen(''); setCustom(false); }}>Subito</button>
                {dayChoices.map(c => (
                    <button key={c.clock} type="button" className={`cm-chip${when === c.clock && !custom ? ' on' : ''}`} onClick={() => { setWhen(c.clock); setCustom(false); }}>{c.label}</button>
                ))}
                <button type="button" className={`cm-chip${custom ? ' on' : ''}`} onClick={() => { setCustom(true); setWhen(when || dayChoices[0].clock); }}>Scegli…</button>
            </div>
            {custom && (
                <input className="cm-field" style={{ marginTop: 8, maxWidth: 240 }} type="datetime-local" aria-label="Giorno e ora (ora del server)" value={when} onChange={e => setWhen(e.target.value || dayChoices[0].clock)} />
            )}
            {(when || fields.kind === 'followup') && (
                <label className="cm-check">
                    <input type="checkbox" checked={fields.stopOnReply} onChange={e => change({ stopOnReply: e.target.checked })} />
                    Non inviarla se prima segno che ha risposto
                </label>
            )}

            {error && <div className="cm-error" role="alert">{error}</div>}
            <div className="cm-send">
                <button type="button" className="btn btn-primary" disabled={busy || !ready} onClick={submit}>
                    {when ? <Clock size={16} /> : <Send size={16} />} {when ? `Programma per ${clockLabel(when)}` : 'Invia'}
                </button>
                <button type="button" className="cm-link muted" onClick={onClose}>Chiudi</button>
                <ConfirmLink label="Elimina bozza" confirm="Elimina davvero" onConfirm={remove} />
                <span className="cm-saved" role="status">{saved ? 'Bozza salvata' : 'Salvo…'}</span>
            </div>
        </div>
    );
}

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

function statusText(item, tz) {
    switch (item.status) {
        case 'sent': return `Inviata ${mailDate(item.sentAt, tz)}`;
        case 'scheduled': return item.quick ? 'Parte tra pochi secondi' : `Programmata per ${mailDate(item.sendAt, tz)}${item.stopOnReply ? ', se non risponde' : ''}`;
        case 'sending': return 'In partenza…';
        case 'held': return 'Ferma: serve la tua conferma';
        case 'failed': return 'Non inviata';
        case 'uncertain': return 'Da controllare';
        case 'stopped': return 'Fermata: il cliente ha risposto';
        case 'reply': return mailDate(item.createdAt, tz);
        default: return 'Bozza da rivedere';
    }
}

function Step({ item, tz, run, onEdit }) {
    const [open, setOpen] = useState(false);
    const { Icon: StatusIcon, tone } = LOOK[item.status] || LOOK.draft;
    const Icon = item.status === 'draft' && item.kind === 'brief' ? Lightbulb : StatusIcon;
    const isReply = item.kind === 'reply';
    return (
        <div className="cm-step">
            <div className="cm-rail"><div className={`cm-dot ${tone}`}><Icon size={17} aria-hidden="true" /></div></div>
            <div className="cm-content">
                <div className="cm-title">{isReply ? 'Il cliente ha risposto' : item.templateName || item.subject || 'Email'} <small>{statusText(item, tz)}</small></div>
                {!isReply && <div className="cm-sub">{item.to || 'Nessun destinatario'}{item.templateName && item.subject ? ` · ${item.subject}` : ''}</div>}
                {item.error && <div className="cm-sub bad">{item.error}{item.retryAt ? ` Riprovo ${mailDate(item.retryAt, tz)}.` : ''}</div>}
                {open && <div className="cm-read"><b>{item.subject}</b>{item.body}{item.attachments?.length ? `\n\nAllegati: ${item.attachments.map(a => a.name).join(', ')}` : ''}</div>}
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

    const { account, tz, now } = state;
    const items = [...state.items].sort((a, b) => {
        const at = i => i.sentAt || i.sendAt || i.createdAt;
        // Le bozze stanno in fondo: sono il prossimo passo
        return (a.status === 'draft') - (b.status === 'draft') || at(a).localeCompare(at(b));
    });
    const mails = items.filter(i => i.kind !== 'reply');
    const lastOut = [...mails].reverse().find(i => i.status === 'sent' || (i.status === 'scheduled' && !i.quick));
    const lastSent = [...mails].reverse().find(i => i.status === 'sent');
    const replied = items.some(i => i.kind === 'reply' && lastSent && i.createdAt > lastSent.sentAt);

    const create = (template, previous) => {
        const packageId = template?.packageId || '';
        const data = { customer: form, packageId, signature: account.signature };
        // Il pacchetto scelto qui entra nella scheda, se non c'era
        if (packageId && !form.packageType) onSetPackage?.(packageId);
        run('draft', {
            customerId: form.id, to: String(form.email || '').trim(),
            subject: fillTemplate(template?.subject, data), body: fillTemplate(template?.body, data),
            attachments: template?.attachments || [], templateId: template?.id || '', templateName: template?.name || '',
            kind: template?.kind || 'other', packageId,
            ...(template?.kind === 'followup' && previous ? { afterId: previous.id, stopOnReply: true } : {}),
        }, created => edit(created.id));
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
            {!account.ready && (
                <div className="cm-banner">
                    <Mail size={18} aria-hidden="true" />
                    <span>{account.lost ? 'Google ha scollegato Gmail: finché non lo ricolleghi non parte niente.' : 'Per inviare collega Gmail. Intanto puoi preparare le bozze.'}</span>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenMail('account')}>{account.lost ? 'Ricollega' : 'Collega'}</button>
                </div>
            )}

            {items.map(item => {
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
                        {lastSent && !replied && <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => run('reply', { customerId: form.id })}><MessageCircleReply size={15} /> Ha risposto</button>}
                    </div>
                    {(actionError || error) && <div className="cm-error" role="alert">{actionError || error}</div>}
                </div>
            </div>
        </div>
    );
}
