import { useState } from 'react';
import { Check, ChevronDown, ChevronRight, Minus } from 'lucide-react';
import FlowEditor, { BlockIcon } from './FlowEditor';
import { mailDate } from '../../utils/mailClient';
import { flowCall } from '../../utils/flowsClient';
import { fillTemplate } from '../../utils/mailTemplates';
import { blockText, blocksProblem, needsYou, runSteps } from '../../utils/flows';

// Un workflow applicato a un cliente: a che punto è, cosa aspetta e i comandi per mandarlo avanti.

// Cosa sta succedendo, in una frase
function runText(run, tz) {
    const w = run.waiting;
    if (run.status === 'done') return run.note || 'Finito';
    if (run.status === 'stopped') return run.note || 'Fermato';
    if (run.archived) return 'Il cliente è archiviato: riprende se lo ripristini';
    if (run.status === 'paused') return run.note || 'In pausa';
    if (!w) return 'In partenza…';
    switch (w.type) {
        case 'email': return w.sendAt ? `Email in partenza ${mailDate(w.sendAt, tz)}` : 'L\'email è pronta: controllala e inviala';
        case 'reply': return `Aspetto la risposta, fino a ${mailDate(w.until, tz)}`;
        case 'time': return `Riprende ${mailDate(w.until, tz)}`;
        case 'task': return 'Aspetto che tu finisca il to-do';
        default: return w.text;
    }
}

function Steps({ run, templates, tz, customer }) {
    return (
        <ol className="fr-steps">
            {runSteps(run).map(({ block, depth, branch, result, state }) => (
                <li key={block.id} className={state} style={depth ? { marginLeft: depth * 22 } : undefined}>
                    <i>{state === 'done' ? (result.skipped ? <Minus size={13} /> : <Check size={13} />) : <BlockIcon type={block.type} size={13} />}</i>
                    <span>
                        {branch && state !== 'done' && <small>{branch === 'yes' ? 'Se sì: ' : 'Se no: '}</small>}{fillTemplate(blockText(block, templates), { customer })}
                        {result?.branch && !result.skipped && <b> {result.branch === 'yes' ? 'Sì' : 'No'}</b>}
                        {result?.text && <b> {result.text}</b>}
                    </span>
                    {state === 'done' && <time>{mailDate(result.at, tz)}</time>}
                </li>
            ))}
        </ol>
    );
}

// onMail: apre la posta del cliente · onGoTo(scheda): cambia scheda del cliente (solo dalla scheda)
export default function FlowRun({ run, customer, templates, tags, tz, title, open: startOpen = false, onMail, onGoTo }) {
    const [open, setOpen] = useState(startOpen);
    const [draft, setDraft] = useState(null); // blocchi mentre li si personalizza
    const [askStop, setAskStop] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const isOpen = run.status === 'active' || run.status === 'paused';
    const waiting = run.status === 'active' ? run.waiting : null;

    const act = async (route, body = {}) => {
        setBusy(true);
        setError('');
        try { await flowCall(route, { id: run.id, ...body }); setAskStop(false); return true; } catch (e) { setError(e.message); return false; } finally { setBusy(false); }
    };
    const button = (label, onClick, primary) => <button key={label} type="button" className={`btn btn-sm ${primary ? 'btn-primary' : 'btn-secondary'}`} disabled={busy} onClick={onClick}>{label}</button>;
    const skip = label => button(label, () => act('skip'));

    let main = [];
    if (run.archived) main = [];
    else if (run.status === 'paused') main = [button('Riprendi', () => act('resume'), true)];
    else if (waiting?.type === 'email') main = [button(waiting.sendAt ? 'Vedi l\'email' : 'Rivedi e invia', onMail, !waiting.sendAt), ...(waiting.sendAt ? [] : [skip('Salta')])];
    else if (waiting?.type === 'reply') main = [skip('Non aspettare')];
    else if (waiting?.type === 'time') main = [skip('Vai avanti ora')];
    else if (waiting?.type === 'task') main = [...(onGoTo ? [button('Apri il to-do', () => onGoTo('todo'), true)] : []), skip('Vai avanti ora')];
    else if (waiting?.type === 'fix') {
        main = [
            ...(waiting.reason === 'deleted' ? [button('Preparala di nuovo', () => act('retry'), true)] : waiting.reason === 'package' ? (onGoTo ? [button('Scegli il pacchetto', () => onGoTo('general'), true)] : []) : [button('Riprova', () => act('retry'), true)]),
            skip('Salta'),
        ];
    }

    return (
        <section className={`fr${needsYou(run) && !run.archived ? ' you' : ''}`}>
            <button type="button" className="fr-head" aria-expanded={open} onClick={() => setOpen(o => !o)}>
                {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                <span><b>{title || run.name}</b><span>{title ? `${run.name} · ` : ''}{runText(run, tz)}</span></span>
            </button>
            {!draft && main.length > 0 && <div className="fr-actions">{main}</div>}
            {error && <p className="fr-error" role="alert">{error}</p>}
            {draft ? (
                <div className="fr-edit">
                    <FlowEditor blocks={draft} onChange={setDraft} done={run.done} templates={templates} tags={tags} showProblems />
                    <div className="fr-actions">
                        <button type="button" className="btn btn-sm btn-primary" disabled={busy || !!blocksProblem(draft, templates)} onClick={async () => { if (await act('edit', { blocks: draft })) setDraft(null); }}>Salva per questo cliente</button>
                        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setDraft(null)}>Annulla</button>
                    </div>
                </div>
            ) : open && (
                <>
                    <Steps run={run} customer={customer} templates={templates} tz={tz} />
                    <div className="fr-actions quiet">
                        {isOpen ? (
                            <>
                                <button type="button" className="fe-link" onClick={() => setDraft(run.blocks)}>Personalizza</button>
                                {run.status === 'active' && <button type="button" className="fe-link" disabled={busy} onClick={() => act('pause')}>Metti in pausa</button>}
                                <button type="button" className="fe-link bad" disabled={busy} onClick={() => (askStop ? act('stop') : setAskStop(true))}>{askStop ? 'Ferma davvero' : 'Ferma'}</button>
                            </>
                        ) : <button type="button" className="fe-link" disabled={busy} onClick={() => act('remove')}>Togli dall&apos;elenco</button>}
                    </div>
                </>
            )}
        </section>
    );
}
