import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Clock, FileText, Send } from 'lucide-react';
import MailEditor from './MailEditor';
import ConfirmLink from './ConfirmLink';
import { mailCall, notifyMailChanged, clockLabel } from '../utils/mailClient';
import { MAIL_PACKAGES, fillTemplate, unfilledFields, missingPhotos, clockAfterDays, toServerClock, isMailAddress } from '../utils/mailTemplates';

const FOLLOWUP_DAYS = 5;

// Salvataggio automatico della bozza: un attimo dopo l'ultima modifica, e comunque chiudendo la schermata
function useAutosave(draft) {
    const latest = useRef(draft);
    const timer = useRef(null);
    const inFlight = useRef(Promise.resolve());
    useEffect(() => { latest.current = draft; });
    const [actions] = useState(() => {
        const send = options => {
            clearTimeout(timer.current);
            timer.current = null;
            const payload = latest.current;
            inFlight.current = inFlight.current.catch(() => {}).then(() => mailCall('draft', payload, options));
            return inFlight.current;
        };
        return {
            later: (onSaved, onError) => { clearTimeout(timer.current); timer.current = setTimeout(() => send().then(onSaved, onError), 700); },
            saveNow: () => send(),
            stop: () => { clearTimeout(timer.current); timer.current = null; return inFlight.current.catch(() => {}); },
            leave: () => { if (timer.current) send({ keepalive: true }).then(notifyMailChanged, () => {}); },
        };
    });
    useEffect(() => actions.leave, [actions]);
    return actions;
}

// ── Preparazione di un'email ──

// compact: versione della casella di posta, con destinatario e oggetto in una riga sola
export default function MailComposer({ item, form, templates, account, tz, now, baseDate, initialAt, compact = false, onDone, onClose, onOpenMail }) {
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
    const [showDetails, setShowDetails] = useState(() => !compact || !isMailAddress(item.to) || !item.subject.trim());
    const [showWhen, setShowWhen] = useState(() => !compact || !!initialAt || item.kind === 'followup');

    const data = useMemo(() => ({ customer: form, packageId: fields.packageId, signature: account.signature }), [form, fields.packageId, account.signature]);
    // I campi [tra parentesi] si riempiono appena il dato c'è, anche se lo aggiungi dopo
    const subject = fillTemplate(fields.subject, data);
    const body = fillTemplate(fields.body, data);
    const missing = unfilledFields(subject, body);
    const missingPics = missingPhotos(body, fields.attachments);

    const draft = useAutosave({ id: item.id, ...fields, subject, body });
    const change = changes => {
        setFields(prev => ({ ...prev, ...changes }));
        setSaved(false);
        setError('');
        draft.later(() => setSaved(true), e => setError(`Bozza non salvata: ${e.message}`));
    };

    // ── Modello e pacchetto ──
    const current = templates.find(t => t.id === fields.templateId);
    const untouched = !current
        ? !body.trim()
        : (item.replyTo || subject === fillTemplate(current.subject, data)) && body === fillTemplate(current.body, data);
    const applyTemplate = template => {
        setAskReplace(null);
        change({
            // Rispondendo l'oggetto resta quello della conversazione
            ...(item.replyTo ? {} : { subject: template.subject }), body: template.body, attachments: template.attachments || [],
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
    const addresses = [form.email, ...(form.extraEmails || [])].map(m => String(m || '').trim()).filter(isMailAddress);
    const ready = account.ready && isMailAddress(fields.to.trim()) && subject.trim() && body.trim() && !missing.length && !missingPics.length;

    const submit = async () => {
        setBusy(true);
        setError('');
        try {
            // Il testo salvato deve essere quello che si vede (con i campi appena riempiti)
            await draft.saveNow();
            if (when) await mailCall('schedule', { id: item.id, at: when });
            else await mailCall('send', { id: item.id });
            onDone();
        } catch (e) {
            setError(e.message);
            setBusy(false);
        }
    };
    const remove = async () => {
        try { await draft.stop(); await mailCall('delete', { id: item.id }); onDone(); } catch (e) { setError(e.message); }
    };

    return (
        <div className={`cm-compose${compact ? ' compact' : ''}`}>
            {!compact && <div className="cm-track" aria-hidden="true">
                <div className={current ? 'on' : ''}><i><Check size={15} /></i>Modello</div>
                <hr className={current ? 'on' : ''} />
                <div className={body.trim() && !missing.length ? 'on' : ''}><i><FileText size={15} /></i>Testo</div>
                <hr className={ready ? 'on' : ''} />
                <div className={ready ? 'on' : ''}><i><Send size={14} /></i>Invio</div>
            </div>}

            {compact ? null : fields.kind === 'brief' && briefs.length > 0 ? (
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

            {!showDetails ? (
                <div className="cm-summary"><span>A <b>{fields.to}</b> · {subject}</span><button type="button" className="cm-link" onClick={() => setShowDetails(true)}>Modifica</button></div>
            ) : (<>
            <label className="cm-label" htmlFor={`to-${item.id}`}>A</label>
            <input id={`to-${item.id}`} className="cm-field" type="email" list={`to-list-${item.id}`} value={fields.to} placeholder="nome@azienda.it" onChange={e => change({ to: e.target.value })} />
            <datalist id={`to-list-${item.id}`}>{addresses.map(a => <option key={a} value={a} />)}</datalist>

            <label className="cm-label" htmlFor={`subject-${item.id}`}>Oggetto</label>
            <input id={`subject-${item.id}`} className="cm-field" value={subject} onChange={e => change({ subject: e.target.value })} />

            </>)}

            {!compact && <label className="cm-label" htmlFor={`body-${item.id}`}>Testo</label>}
            <MailEditor
                id={`body-${item.id}`} body={body} files={fields.attachments} customerFiles={customerFiles} rows={compact ? 4 : 10}
                className={compact ? 'short' : ''} placeholder={compact ? 'Scrivi…' : ''} onChange={change}
            />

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

            {missingPics.length > 0 && <div className="cm-missing" role="status">Manca la foto per <b>{missingPics.join(', ')}</b>: aggiungila o togli il segno dal testo.</div>}

            {showWhen && (<>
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
                    Non inviarla se prima il cliente risponde
                </label>
            )}
            </>)}

            {error && <div className="cm-error" role="alert">{error}</div>}
            <div className="cm-send">
                <button type="button" className="btn btn-primary" disabled={busy || !ready} onClick={submit}>
                    {when ? <Clock size={16} /> : <Send size={16} />} {when ? `Programma per ${clockLabel(when)}` : 'Invia'}
                </button>
                {!showWhen && <button type="button" className="btn btn-secondary btn-icon-sm cm-later" title="Programma l'invio" aria-label="Programma l'invio" onClick={() => setShowWhen(true)}><Clock size={16} /></button>}
                {compact && (
                    <select className="cm-field cm-pick" aria-label="Usa un modello" value={current ? fields.templateId : ''} onChange={e => chooseTemplate(templates.find(t => t.id === e.target.value))}>
                        <option value="" disabled>Modello…</option>
                        {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                )}
                <button type="button" className="cm-link muted" onClick={onClose}>Chiudi</button>
                <ConfirmLink label="Elimina bozza" confirm="Elimina davvero" onConfirm={remove} />
                <span className="cm-saved" role="status">{saved ? 'Bozza salvata' : 'Salvo…'}</span>
            </div>
        </div>
    );
}
