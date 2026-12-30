import { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, LayoutTemplate, Send, Trash2, X } from 'lucide-react';
import FieldText from './FieldText';
import MailEditor from './MailEditor';
import ConfirmLink from './ConfirmLink';
import MailMenu from './MailMenu';
import { mailCall, notifyMailChanged, clockLabel } from '../utils/mailClient';
import { fieldValue, fillTemplate, unfilledFields, missingPhotos, clockAfterDays, toServerClock, isMailAddress, mailAddresses, MAX_CC, asksQuote, customerQuote, needsQuote, withQuote, carriesQuote, quoteDocs, withQuoteDocs } from '../utils/mailTemplates';
import { followReplaced } from '../utils/calcQuotes';

const FOLLOWUP_DAYS = 5;

// Salvataggio automatico della bozza: un attimo dopo l'ultima modifica, e comunque chiudendo la schermata
const written = new Map();
const PENDING = '9999';
const lastWritten = item => {
    const mine = written.get(item.id);
    return mine && mine.updatedAt >= String(item.updatedAt || '') ? { ...item, ...mine.draft } : item;
};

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
            written.set(payload.id, { draft: payload, updatedAt: PENDING });
            inFlight.current = inFlight.current.catch(() => {}).then(() => mailCall('draft', payload, options)).then(result => {
                if (written.get(payload.id)?.draft === payload) written.set(payload.id, { draft: payload, updatedAt: String(result?.updatedAt || '') });
                return result;
            });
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

// Destinatario e oggetto stanno in una riga sola finché vanno bene
export default function MailComposer({ item: stored, form, templates, account, tz, now, baseDate, initialAt, people = [], docs, previous = null, onDone, onClose, onOpenMail, onNeedQuote }) {
    const [item] = useState(() => lastWritten(stored));
    const [fields, setFields] = useState(() => ({
        to: item.to, cc: item.cc || '', subject: item.subject, body: item.body, attachments: item.attachments || [],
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
    const [showCc, setShowCc] = useState(() => !!item.cc);
    const [showWhen, setShowWhen] = useState(() => !!initialAt || item.kind === 'followup');

    const data = useMemo(() => ({ customer: form, packageId: fields.packageId, signature: account.signature, me: account.me }), [form, fields.packageId, account.signature, account.me]);
    // I campi [tra parentesi] si riempiono appena il dato c'è, anche se lo aggiungi dopo
    const subject = fillTemplate(fields.subject, data);
    const body = fillTemplate(fields.body, data);
    const missing = unfilledFields(subject, body);
    const attachments = withQuote(followReplaced(fields.attachments, form, stored.status === 'draft'), form);
    const noQuote = needsQuote(attachments) || (asksQuote({ body }) && !customerQuote(form));
    const missingPics = missingPhotos(body, attachments);

    const draft = useAutosave({ id: item.id, ...fields, subject, body, attachments });
    const change = changes => {
        const joined = changes.attachments && !carriesQuote(attachments, form) ? { ...changes, attachments: withQuoteDocs(changes.attachments, docs, form) } : changes;
        setFields(prev => ({ ...prev, ...joined }));
        setSaved(false);
        setError('');
        draft.later(() => setSaved(true), e => setError(`Bozza non salvata: ${e.message}`));
    };

    // ── Modello ──
    const current = templates.find(t => t.id === fields.templateId);
    const untouched = !current
        ? !body.trim()
        : (item.replyTo || subject === fillTemplate(current.subject, data)) && body === fillTemplate(current.body, data);
    const applyTemplate = template => {
        setAskReplace(null);
        change({
            // Rispondendo l'oggetto resta quello della conversazione
            ...(item.replyTo ? {} : { subject: template.subject }), body: template.body, attachments: withQuoteDocs(template.attachments, docs, form),
            templateId: template.id, templateName: template.name, kind: template.kind, packageId: template.packageId || '',
        });
    };
    const chooseTemplate = template => {
        if (!template || template.id === fields.templateId) return;
        if (untouched) applyTemplate(template);
        else setAskReplace(template);
    };

    // ── Allegati ──
    const customerFiles = (form.files || []).filter(f => f.storedPath && !attachments.some(a => a.path === f.storedPath));
    const addresses = [form.email, ...(form.extraEmails || [])].map(m => String(m || '').trim()).filter(isMailAddress);
    const stranger = !addresses.some(a => a.toLowerCase() === fields.to.trim().toLowerCase());
    const cc = mailAddresses(fields.cc);
    const wrongCc = cc.find(a => !isMailAddress(a));
    const ccProblem = wrongCc ? `Indirizzo non valido: ${wrongCc}` : cc.length > MAX_CC ? `Al massimo ${MAX_CC} indirizzi` : '';
    const used = [fields.to, account.email, ...cc].map(a => String(a || '').trim().toLowerCase());
    const ccIdeas = [...new Set([...addresses, ...people].map(a => a.toLowerCase()))].filter(a => isMailAddress(a) && !used.includes(a)).slice(0, 4);
    const title = item.replyTo ? 'Rispondi' : isFollowup ? 'Sollecito' : 'Nuovo messaggio';
    const ready = account.ready && isMailAddress(fields.to.trim()) && !ccProblem && subject.trim() && body.trim() && !missing.length && !missingPics.length && !noQuote;

    const submit = async () => {
        setBusy(true);
        setError('');
        try {
            // Il testo salvato deve essere quello che si vede (con i campi appena riempiti)
            await draft.saveNow();
            if (when) await mailCall('schedule', { id: item.id, at: when });
            else await mailCall('send', { id: item.id });
            written.delete(item.id);
            onDone();
        } catch (e) {
            setError(e.message);
            setBusy(false);
        }
    };
    const remove = async () => {
        try { await draft.stop(); await mailCall('delete', { id: item.id }); written.delete(item.id); onDone(); } catch (e) { setError(e.message); }
    };

    return (
        <div className="cm-compose">
            <header className="cm-top">
                <b>{title}</b>
                <span className="cm-saved" role="status">{saved ? 'Bozza salvata' : 'Salvo…'}</span>
                <button type="button" className="me-ico" title="Chiudi: la bozza resta" aria-label="Chiudi" onClick={onClose}><X size={18} aria-hidden="true" /></button>
            </header>
            {item.seq && <div className="cm-seq">Sequenza «{item.seq.name}», email {item.seq.step} di {item.seq.total}{item.seq.step < item.seq.total ? ': le successive aspettano questa' : ''}</div>}
            {askReplace && (
                <div className="cm-missing" role="alert">
                    Hai modificato il testo: passando a «{askReplace.name}» lo perdi.
                    <div className="cm-row">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => applyTemplate(askReplace)}>Sostituisci</button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAskReplace(null)}>Tieni il mio testo</button>
                    </div>
                </div>
            )}

            <div className="cm-line">
                <label htmlFor={`to-${item.id}`}>A</label>
                <input id={`to-${item.id}`} type="email" list={`to-list-${item.id}`} value={fields.to} placeholder="nome@azienda.it" onChange={e => change({ to: e.target.value })} />
                <datalist id={`to-list-${item.id}`}>{addresses.map(a => <option key={a} value={a} />)}</datalist>
                {!showCc && <button type="button" className="cm-link muted" aria-label="Aggiungi CC" onClick={() => setShowCc(true)}>Cc</button>}
            </div>
            {showCc && (
                <div className="cm-line">
                    <label htmlFor={`cc-${item.id}`}>Cc</label>
                    <input id={`cc-${item.id}`} type="text" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus={!item.cc} value={fields.cc} placeholder="Più indirizzi separati da una virgola" aria-invalid={!!ccProblem} onChange={e => change({ cc: e.target.value })} />
                    {ccIdeas.length > 0 && <div className="cm-cc-ideas">{ccIdeas.map(a => <button key={a} type="button" className="cm-chip" onClick={() => change({ cc: [...cc, a].join(', ') })}>+ {a}</button>)}</div>}
                    {ccProblem && <p className="cm-cc-problem">{ccProblem}</p>}
                </div>
            )}
            <div className="cm-line">
                <FieldText id={`subject-${item.id}`} single aria-label="Oggetto" placeholder="Oggetto" value={subject} onChange={text => change({ subject: text })} actualValue={f => fieldValue(f, data)} />
            </div>

            <MailEditor
                id={`body-${item.id}`} body={body} files={attachments} customerFiles={customerFiles} docs={docs}
                className="fill" placeholder="Scrivi… ( [ per inserire un dato )" onChange={change} actualValue={f => fieldValue(f, data)}
                ai={{ data, subject, reply: !!item.replyTo, previous: isFollowup ? previous?.body : '', about: isFollowup ? 'sollecito, il cliente non ha risposto a <precedente>' : fields.templateName }}
                bar={tools => (
                    <div className="me-bar">
                        {isMailAddress(fields.to) && <p className={`cm-to${stranger ? ' bad' : ''}`} role="status">Parte per <b>{fields.to.trim()}</b>{cc.length > 0 && ` e ${cc.length} in CC`}{stranger && ` · non è un indirizzo di ${form.name || 'questo cliente'}`}</p>}
                        <button type="button" className={`btn btn-primary${when ? ' later' : ''}`} disabled={busy || !ready} onClick={submit}>
                            {when ? <Clock size={16} /> : <Send size={16} />} {when ? `Programma per ${clockLabel(when)}` : 'Invia'}
                        </button>
                        <button type="button" className={`me-ico${showWhen ? ' on' : ''}`} aria-expanded={showWhen} title="Programma l'invio" aria-label="Programma l'invio" onClick={() => setShowWhen(!showWhen)}><Clock size={18} aria-hidden="true" /></button>
                        <i aria-hidden="true" />
                        {tools}
                        {templates.length > 0 && <MailMenu icon={LayoutTemplate} label="Usa un modello" items={templates.map(t => ({ key: t.id, text: t.name, on: t.id === fields.templateId, onPick: () => chooseTemplate(t) }))} />}
                        <ConfirmLink icon={Trash2} label="Elimina bozza" confirm="Elimina davvero" onConfirm={remove} />
                    </div>
                )}
            >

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

            {noQuote && <div className="cm-missing" role="status">Manca il preventivo di {form.name || 'questo cliente'}. <button type="button" className="cm-link" onClick={onNeedQuote}>Crealo adesso</button></div>}
            {carriesQuote(attachments, form) && !quoteDocs(docs).length && <p className="cm-hint">Vuoi mandare anche Termini e Privacy insieme al preventivo? <button type="button" className="cm-link" onClick={() => onOpenMail('docs')}>Scegli i documenti</button></p>}
            {missingPics.length > 0 && <div className="cm-missing" role="status">Manca la foto per <b>{missingPics.join(', ')}</b>: aggiungila o togli il segno dal testo.</div>}

            {showWhen && (<div className="cm-when">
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
            </div>)}

            {error && <div className="cm-error" role="alert">{error}</div>}
            </MailEditor>
        </div>
    );
}
