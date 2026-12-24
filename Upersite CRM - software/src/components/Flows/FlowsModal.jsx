import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ListChecks, Plus, Search, Workflow, X } from 'lucide-react';
import CustomerLogo from '../CustomerLogo';
import FRAME_CSS from '../roiModalCss';
import FLOW_CSS from './flowCss';
import FlowEditor, { BlockIcon, StartEditor } from './FlowEditor';
import FlowRun from './FlowRun';
import { isOverlayOpen } from '../../utils/fileViewer';
import { EXAMPLES, blockText, blocksProblem, copyBlocks, flowProblems, fromLegacy, isAutomatic, needsYou, startText } from '../../utils/flows';
import { flowCall, useFlows } from '../../utils/flowsClient';
import { mailDate } from '../../utils/mailClient';
import { templatesOf } from '../../utils/mailTemplates';
import { generateId } from '../../utils/storage';

// Finestra "Workflow": si preparano una volta, si applicano ai clienti e si vede a che punto sono.

const isRunning = run => run.status === 'active' || run.status === 'paused';
const nameOf = customer => customer?.name || customer?.company || 'Cliente eliminato';

function Chain({ blocks, templates }) {
    return (
        <div className="fl-chain">
            {blocks.map(b => <span key={b.id}><BlockIcon type={b.type} size={13} /> {blockText(b, templates)}</span>)}
        </div>
    );
}

// ── Elenco ──

function FlowList({ workflows, logs, runs, templates, tz, onNew, onEdit, onApply, onSave, onOpenOld }) {
    const [picking, setPicking] = useState(false);
    const examples = picking || !workflows.length;
    const lastOf = w => {
        const run = runs.find(r => r.workflowId === w.id);
        const log = logs.filter(l => l.workflowId === w.id).at(-1);
        const last = run?.startedAt || log?.startedAt;
        return last ? `ultima volta ${mailDate(last, tz)}` : '';
    };
    return (
        <>
            {examples ? (
                <section className="fl-new">
                    <h3>{workflows.length ? 'Da cosa parti?' : 'Prepara il primo workflow'}</h3>
                    {!workflows.length && <p>È una fila di passaggi, per esempio email, attesa, to-do. Lo prepari una volta e poi lo applichi ai clienti che vuoi.</p>}
                    <div className="fl-examples">
                        {EXAMPLES.map(e => <button key={e.id} type="button" onClick={() => onNew({ name: e.name, ...e.build() })}><b>{e.name}</b><span>{e.about}</span></button>)}
                        <button type="button" onClick={() => onNew({ name: '', start: { type: 'manual' }, blocks: [] })}><b>Vuoto</b><span>Lo costruisci tu da zero</span></button>
                    </div>
                    {workflows.length > 0 && <button type="button" className="fe-link" onClick={() => setPicking(false)}>Annulla</button>}
                </section>
            ) : <button type="button" className="btn btn-primary fl-add" onClick={() => setPicking(true)}><Plus size={16} /> Nuovo workflow</button>}

            {workflows.map(w => {
                const flow = w.blocks ? w : fromLegacy(w);
                const on = w.enabled !== false;
                if (!flow) {
                    return (
                        <article key={w.id} className="fl-card">
                            <header><b>{w.name || 'Senza nome'}</b><Toggle on={on} onChange={enabled => onSave({ ...w, enabled })} /></header>
                            <p>Fatto con l&apos;editor di prima. Continua a funzionare.</p>
                            <footer><button type="button" className="btn btn-sm btn-secondary" onClick={onOpenOld}>Apri</button></footer>
                        </article>
                    );
                }
                const problems = flowProblems(flow, templates);
                const active = runs.filter(r => r.workflowId === w.id && isRunning(r) && r.customerId).length;
                return (
                    <article key={w.id} className={`fl-card${on || !isAutomatic(flow) ? '' : ' off'}`}>
                        <header><b>{flow.name || 'Senza nome'}</b>{isAutomatic(flow) && <Toggle on={on} onChange={enabled => onSave({ ...w, enabled, updatedAt: new Date().toISOString() })} />}</header>
                        <p>{[startText(flow.start), active ? `in corso con ${active} client${active > 1 ? 'i' : 'e'}` : '', lastOf(w)].filter(Boolean).join(' · ')}</p>
                        <Chain blocks={flow.blocks} templates={templates} />
                        {problems.length > 0 && <p className="bad">Da completare: {problems[0].charAt(0).toLowerCase() + problems[0].slice(1)}</p>}
                        <footer>
                            {flow.start.type !== 'time' && <button type="button" className="btn btn-sm btn-primary" disabled={problems.length > 0} onClick={() => onApply(flow)}>Applica a…</button>}
                            <button type="button" className="btn btn-sm btn-secondary" onClick={() => onEdit(flow)}>Modifica</button>
                        </footer>
                    </article>
                );
            })}
        </>
    );
}

function Toggle({ on, onChange }) {
    return <button type="button" role="switch" aria-checked={on} aria-label="Acceso" title={on ? 'Acceso: tocca per spegnerlo' : 'Spento: tocca per accenderlo'} className={`fl-switch${on ? ' on' : ''}`} onClick={() => onChange(!on)}><i /></button>;
}

// ── Modifica ──

function FlowForm({ flow, saved, templates, tags, customers, onChange, onSave, onApply, onDelete, onBack }) {
    const [ask, setAsk] = useState('');
    const [show, setShow] = useState(false);
    const problems = flowProblems(flow, templates);
    const changed = JSON.stringify(flow) !== saved;
    const back = () => (changed ? setAsk('leave') : onBack());
    return (
        <div className="fl-form">
            <div className="fl-top">
                <button type="button" className="fl-back" aria-label="Torna ai workflow" title="Torna ai workflow" onClick={back}><ChevronLeft size={20} /></button>
                <input className="fl-name" value={flow.name} aria-label="Nome del workflow" placeholder="Nome del workflow" autoFocus={!flow.name} onChange={e => onChange({ ...flow, name: e.target.value })} />
            </div>
            {ask === 'leave' && (
                <div className="fl-ask" role="alert">Hai modifiche non salvate.
                    <button type="button" className="btn btn-sm btn-primary" onClick={() => { onSave(flow); onBack(); }}>Salva ed esci</button>
                    <button type="button" className="btn btn-sm btn-ghost" onClick={onBack}>Esci senza salvare</button>
                </div>
            )}
            <StartEditor start={flow.start} tags={tags} customers={customers} onChange={start => onChange({ ...flow, start })} />
            <FlowEditor blocks={flow.blocks} onChange={blocks => onChange({ ...flow, blocks })} templates={templates} tags={tags} noCustomer={flow.start.type === 'time' && !flow.start.customerId} showProblems={show} />
            <div className="fl-save">
                <button type="button" className="btn btn-primary" disabled={!changed} onClick={() => { onSave(flow); setShow(true); }}>{changed ? 'Salva' : 'Salvato'}</button>
                {flow.start.type !== 'time' && <button type="button" className="btn btn-secondary" onClick={() => { if (problems.length) { setShow(true); return; } if (changed) onSave(flow); onApply(flow); }}>{changed ? 'Salva e applica a…' : 'Applica a…'}</button>}
                {show && problems.length > 0 && <span className="bad">{problems[0]}</span>}
                <button type="button" className="fe-link bad" onClick={() => (ask === 'delete' ? onDelete(flow) : setAsk('delete'))}>{ask === 'delete' ? 'Elimina davvero' : 'Elimina'}</button>
            </div>
            {saved !== '' && <small className="fl-hint">Le modifiche valgono per i prossimi clienti. Quelli già in corso vanno avanti com&apos;erano.</small>}
        </div>
    );
}

// ── Applica ai clienti ──

function ApplyForm({ flow, customers, runs, templates, tags, onDone, onBack }) {
    const [chosen, setChosen] = useState([]);
    const [query, setQuery] = useState('');
    const [blocks, setBlocks] = useState(null); // copia da personalizzare
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const running = useMemo(() => new Set(runs.filter(r => r.workflowId === flow.id && isRunning(r)).map(r => String(r.customerId))), [runs, flow.id]);
    const words = query.trim().toLowerCase();
    const list = customers.filter(c => !words || `${c.name} ${c.company} ${c.email}`.toLowerCase().includes(words))
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    const toggle = id => setChosen(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
    const start = async () => {
        setBusy(true);
        setError('');
        try {
            const result = await flowCall('start', { workflowId: flow.id, name: flow.name, blocks: blocks || flow.blocks, customerIds: chosen });
            onDone(result.started.length);
        } catch (e) { setError(e.message); setBusy(false); }
    };
    return (
        <div className="fl-form">
            <div className="fl-top">
                <button type="button" className="fl-back" aria-label="Indietro" title="Indietro" onClick={onBack}><ChevronLeft size={20} /></button>
                <h3>Applica «{flow.name || 'Senza nome'}» a…</h3>
            </div>
            <label className="fl-search"><Search size={16} /><input value={query} placeholder="Cerca un cliente" aria-label="Cerca un cliente" onChange={e => setQuery(e.target.value)} /></label>
            <div className="fl-people">
                {list.map(c => {
                    const already = running.has(String(c.id));
                    return (
                        <label key={c.id} className={already ? 'off' : ''}>
                            <input type="checkbox" disabled={already} checked={chosen.includes(c.id)} onChange={() => toggle(c.id)} />
                            <i><CustomerLogo customer={c} letters={2} /></i>
                            <span><b>{c.name || c.company || 'Senza nome'}</b><small>{already ? 'già in corso' : [c.name && c.company, c.email || 'senza email'].filter(Boolean).join(' · ')}</small></span>
                        </label>
                    );
                })}
                {!list.length && <p className="ff-note">Nessun cliente trovato.</p>}
            </div>
            {blocks ? (
                <>
                    <h4>Solo per questa volta</h4>
                    <FlowEditor blocks={blocks} onChange={setBlocks} templates={templates} tags={tags} showProblems />
                </>
            ) : <Chain blocks={flow.blocks} templates={templates} />}
            <div className="fl-save">
                <button type="button" className="btn btn-primary" disabled={busy || !chosen.length || (!!blocks && (!blocks.length || !!blocksProblem(blocks, templates)))} onClick={start}>
                    {chosen.length > 1 ? `Avvia per ${chosen.length} clienti` : 'Avvia'}
                </button>
                <button type="button" className="fe-link" onClick={() => setBlocks(blocks ? null : copyBlocks(flow.blocks))}>{blocks ? 'Usa quello normale' : 'Personalizza per questa volta'}</button>
                {error && <span className="bad" role="alert">{error}</span>}
            </div>
        </div>
    );
}

// ── In corso ──

function RunsTab({ runs, customers, templates, tags, tz, onMail, onOpenCustomer }) {
    const byId = useMemo(() => new Map(customers.map(c => [String(c.id), c])), [customers]);
    const groups = [
        ['Aspettano te', runs.filter(r => needsYou(r) && !r.archived)],
        ['In corso', runs.filter(r => isRunning(r) && (!needsYou(r) || r.archived))],
        ['Finiti', runs.filter(r => !isRunning(r)).slice(0, 40)],
    ];
    if (!runs.length) return <div className="roi-empty">Quando applichi un workflow a un cliente, qui vedi a che punto è.</div>;
    return groups.map(([title, list]) => list.length > 0 && (
        <Fragment key={title}>
            <h4>{title}</h4>
            {list.map(run => {
                const customer = byId.get(String(run.customerId));
                return (
                    <FlowRun key={run.id} run={run} customer={customer} templates={templates} tags={tags} tz={tz} title={run.customerId ? nameOf(customer) : ''}
                        onMail={() => onMail(run.customerId)} onGoTo={customer ? tab => onOpenCustomer(customer, tab) : undefined} />
                );
            })}
        </Fragment>
    ));
}

export default function FlowsModal({ workflows, workflowLogs, customers, settings, tags, onSave, onDelete, onOpenOld, onMail, onOpenCustomer, onClose }) {
    const { state, error } = useFlows();
    const frame = useRef(null);
    const [tab, setTab] = useState('flows');
    const [draft, setDraft] = useState(null); // { flow, saved } in modifica
    const [applying, setApplying] = useState(null);
    const [started, setStarted] = useState(0);
    const templates = useMemo(() => templatesOf(settings), [settings]);
    const runs = state?.runs || [];
    const waiting = runs.filter(r => needsYou(r) && !r.archived).length;
    const dirty = !!draft && JSON.stringify(draft.flow) !== draft.saved && (draft.flow.blocks.length > 0 || !!draft.flow.name);

    useEffect(() => {
        const onKey = e => { if (e.key === 'Escape' && !isOverlayOpen(frame.current) && !dirty) { e.stopPropagation(); onClose(); } };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    }, [onClose, dirty]);

    const edit = (flow, isNew = false) => setDraft({ flow, saved: isNew ? '' : JSON.stringify(flow) });
    const save = flow => {
        const now = new Date().toISOString();
        onSave({ enabled: true, createdAt: now, ...flow, name: flow.name.trim() || 'Senza nome', updatedAt: now });
        setDraft({ flow, saved: JSON.stringify(flow) });
    };
    const go = next => { setTab(next); setApplying(null); setStarted(0); };
    const tabs = [{ id: 'flows', label: 'I miei workflow', Icon: Workflow }, { id: 'runs', label: 'In corso', Icon: ListChecks, count: waiting }];

    let body;
    if (tab === 'runs') {
        body = (
            <>
                {started > 0 && <div className="fl-ok" role="status">Avviato per {started} client{started > 1 ? 'i' : 'e'}.</div>}
                <RunsTab runs={runs} customers={customers} templates={templates} tags={tags} tz={state?.tz} onMail={onMail} onOpenCustomer={onOpenCustomer} />
            </>
        );
    } else if (applying) {
        body = <ApplyForm flow={applying} customers={customers.filter(c => !c.archivedAt)} runs={runs} templates={templates} tags={tags} onBack={() => setApplying(null)} onDone={count => { setApplying(null); setDraft(null); setTab('runs'); setStarted(count); }} />;
    } else if (draft) {
        body = (
            <FlowForm
                key={draft.flow.id} flow={draft.flow} saved={draft.saved} templates={templates} tags={tags} customers={customers.filter(c => !c.archivedAt)}
                onChange={flow => setDraft(d => ({ ...d, flow }))} onSave={save} onApply={setApplying} onBack={() => setDraft(null)}
                onDelete={flow => { onDelete(flow.id); setDraft(null); }}
            />
        );
    } else {
        body = (
            <FlowList
                workflows={workflows} logs={workflowLogs} runs={runs} templates={templates} tz={state?.tz} onSave={onSave} onOpenOld={onOpenOld} onApply={setApplying}
                onEdit={flow => edit(flow)} onNew={flow => edit({ id: generateId(), ...flow }, true)}
            />
        );
    }

    return (
        <div className="roi-overlay" ref={frame} onClick={e => { if (e.target === e.currentTarget && !dirty) onClose(); }}>
            <div className="roi-card full" role="dialog" aria-label="Workflow">
                <div className="roi-head">
                    <h2>Workflow</h2>
                    <div className="roi-seg" role="tablist">
                        {tabs.map(t => <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => go(t.id)}><t.Icon size={15} /> {t.label}{t.count > 0 && <em className="fl-count">{t.count}</em>}</button>)}
                    </div>
                    <button className="roi-close" onClick={() => { if (!dirty || window.confirm('Chiudere senza salvare il workflow?')) onClose(); }} title="Chiudi (Esc)" aria-label="Chiudi"><X size={18} /></button>
                </div>
                <div className="roi-body">
                    <div className="fl">
                        {error && <p className="fr-error" role="alert">{error}</p>}
                        {body}
                    </div>
                </div>
            </div>
            <style>{FRAME_CSS + FLOW_CSS}</style>
        </div>
    );
}
