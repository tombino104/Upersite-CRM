import { useState } from 'react';
import { ChevronDown, Send, TriangleAlert } from 'lucide-react';
import ConfirmLink from './ConfirmLink';
import MailText from './MailText';
import { clockLabel, mailCall, mailDate, notifyMailChanged, startSequence } from '../utils/mailClient';
import { customerQuote, fillDates } from '../utils/mailTemplates';
import { aboutSequence, customerProblem, needsYou, nextAt, planFor, sendsQuote } from '../utils/sequences';

// Pezzi delle sequenze usati sia nella finestra Email sia nella scheda del cliente.

// ── Cosa parte e quando ──

function PlanRow({ when, mark = '', subject, children }) {
    const [open, setOpen] = useState(false);
    return (
        <li className={mark}>
            <button type="button" className="sq-plan-head" aria-expanded={open} disabled={!children} onClick={() => setOpen(o => !o)}>
                <time>{when}</time><span>{subject || 'Senza oggetto'}</span>{children && <ChevronDown size={15} aria-hidden="true" />}
            </button>
            {open && <div className="sq-plan-text">{children}</div>}
        </li>
    );
}

export function SequencePlan({ sequence, customer, account, now, tz }) {
    return (
        <ol className="sq-plan">
            {planFor(sequence, { customer, account, now, tz }).map(m => (
                <PlanRow key={m.id} when={m.at ? clockLabel(m.at) : 'Subito'} subject={m.subject}><MailText text={m.body} files={m.attachments} /></PlanRow>
            ))}
        </ol>
    );
}

// ── Avvio per un cliente, dalla sua conversazione ──

export function SequenceStart({ sequence, customer, state, onStarted, onCancel, onOpenAccount, onNeedQuote }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const { account, now, tz } = state;
    const problem = customerProblem(sequence, { customer, account, now, tz });
    const noQuote = sendsQuote(sequence) && !customerQuote(customer);
    const unable = !account.ready ? 'Collega prima Gmail.' : sequence.stopOnReply && !account.canRead ? 'Ricollega Gmail: senza leggere le risposte la sequenza non saprebbe quando fermarsi.' : '';
    const start = async () => {
        setBusy(true);
        setError('');
        try {
            const { skipped } = await startSequence(sequence, [customer]);
            if (skipped.length) throw new Error(`Non è partita: ${skipped[0].reason}`);
            onStarted();
        } catch (e) { setError(e.message); setBusy(false); }
    };
    return (
        <div className="sq-start">
            <b>Sequenza «{sequence.name || 'Senza nome'}»</b>
            <p>{aboutSequence(sequence)}. Parte da sola, non devi fare altro.</p>
            <SequencePlan sequence={sequence} customer={customer} account={account} now={now} tz={tz} />
            {problem && <div className="cm-missing" role="status">Non può partire: {problem}. {noQuote ? <button type="button" className="cm-link" onClick={onNeedQuote}>Crea il preventivo</button> : 'Completa la scheda del cliente.'}</div>}
            {unable && <div className="cm-missing" role="status">{unable} <button type="button" className="cm-link" onClick={() => onOpenAccount('account')}>Apri Casella</button></div>}
            {error && <div className="cm-error" role="alert">{error}</div>}
            <div className="cm-row">
                <button type="button" className="btn btn-primary" disabled={busy || !!problem || !!unable} onClick={start}><Send size={16} /> Avvia</button>
                <button type="button" className="cm-link muted" onClick={onCancel}>Annulla</button>
            </div>
        </div>
    );
}

// ── Una sequenza avviata ──

function runText(run, tz) {
    const sent = `${run.sent} di ${run.total} inviate`;
    switch (run.status) {
        case 'active': return needsYou(run.next) ? `${sent} · la ${run.next.seq.step}ª aspetta te` : `${sent} · la prossima ${mailDate(nextAt(run.next), tz)}`;
        case 'replied': return run.sent ? `Ha risposto dopo ${run.sent === 1 ? 'la prima email' : `${run.sent} email`}` : 'Ha scritto prima della prima email';
        case 'done': return `Finita: ${run.total === 1 ? 'email inviata' : `${run.total} email inviate`}`;
        default: return `Fermata: ${sent}`;
    }
}

const STATUS = { sent: 'sent', stopped: 'off', held: 'bad', failed: 'bad', uncertain: 'bad', draft: 'bad' };

// title: nome del cliente (nell'elenco) · onEdit(email): modifica una delle prossime · onOpen: apre la conversazione
export function SequenceRun({ run, title, tz, onEdit, onOpen }) {
    const [open, setOpen] = useState(false);
    const [error, setError] = useState('');
    const stop = async () => {
        setError('');
        try { await mailCall('sequence/stop', { run: run.id }); } catch (e) { setError(e.message); }
        notifyMailChanged();
    };
    const you = run.status === 'active' && needsYou(run.next);
    return (
        <section className={`sq-run${you ? ' bad' : ''}`}>
            <div className="sq-run-head">
                <button type="button" aria-expanded={open} onClick={() => setOpen(o => !o)}>
                    {you ? <TriangleAlert size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
                    <span><b>{title || `Sequenza «${run.name}»`}</b><small>{title ? `«${run.name}» · ` : ''}{runText(run, tz)}</small></span>
                </button>
                {onOpen && <button type="button" className="cm-link" onClick={onOpen}>Apri</button>}
                {run.status === 'active' && <ConfirmLink label="Ferma" confirm="Ferma davvero" onConfirm={stop} />}
            </div>
            {error && <div className="cm-error" role="alert">{error}</div>}
            {open && (
                <ol className="sq-plan">
                    {run.mails.map(m => {
                        const waiting = m.status === 'scheduled' || m.status === 'sending';
                        const when = m.status === 'sent' ? `Inviata ${mailDate(m.sentAt, tz)}` : m.status === 'stopped' ? 'Non inviata' : waiting ? mailDate(nextAt(m), tz) : 'Aspetta te';
                        return (
                            <PlanRow key={m.id} when={when} subject={fillDates(m.subject, nextAt(m))} mark={STATUS[m.status] || ''}>
                                {m.body && <><MailText text={waiting ? fillDates(m.body, nextAt(m)) : m.body} files={m.attachments} />{onEdit && m.status === 'scheduled' && <button type="button" className="cm-link" onClick={() => onEdit(m)}>Modifica questa email</button>}</>}
                            </PlanRow>
                        );
                    })}
                </ol>
            )}
        </section>
    );
}
