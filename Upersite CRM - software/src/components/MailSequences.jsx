import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronLeft, Copy, Plus, Search, Send, Trash2 } from 'lucide-react';
import ConfirmLink from './ConfirmLink';
import CustomerLogo from './CustomerLogo';
import FieldText from './FieldText';
import MailEditor from './MailEditor';
import QuickQuote from './QuickQuote';
import { SequencePlan, SequenceRun } from './SequenceParts';
import { startSequence } from '../utils/mailClient';
import { customerQuote } from '../utils/mailTemplates';
import { generateId } from '../utils/storage';
import { DEFAULT_SEQUENCES, aboutSequence, customerProblem, needsYou, newSequence, newStep, runsOf, sendsQuote, sequenceProblem, waitText } from '../utils/sequences';

// Scheda "Sequenze" della finestra Email: si scrivono le email una volta, si avviano sui clienti e poi partono da sole.

const nameOf = customer => customer?.name || customer?.company || 'Cliente eliminato';
const people = n => `${n} client${n === 1 ? 'e' : 'i'}`;

// ── Modifica ──

const DAY_CHOICES = [1, 2, 3, 4, 5, 6, 7, 10, 14, 21, 30, 45, 60, 90];

function StepCard({ step, before, index, last, open, templates, docs, onOpen, onChange, onMove, onRemove }) {
    const set = changes => onChange({ ...step, ...changes });
    const days = [...new Set([...(index ? [] : [0]), ...DAY_CHOICES, step.days])].sort((a, b) => a - b);
    const line = step.body.replace(/\s+/g, ' ').trim();
    return (
        <>
            <div className="sq-wait">
                <select className="cm-field" aria-label={`Quando parte la ${index + 1}ª email`} value={step.days} onChange={e => set({ days: Number(e.target.value) })}>
                    {days.map(d => <option key={d} value={d}>{waitText(d, !index)}</option>)}
                </select>
            </div>
            <section className={`sq-step${open ? ' open' : ''}`}>
                <div className="sq-step-head">
                    <button type="button" aria-expanded={open} onClick={onOpen}>
                        <i>{index + 1}</i>
                        <span><b>{step.subject || (index ? 'Risponde all\'email prima' : 'Senza oggetto')}</b><small>{line || 'Ancora da scrivere'}</small></span>
                        <ChevronDown size={16} aria-hidden="true" />
                    </button>
                    <div className="sq-tools">
                        <button type="button" title="Sposta su" aria-label="Sposta su" disabled={!index} onClick={() => onMove(-1)}><ArrowUp size={15} /></button>
                        <button type="button" title="Sposta giù" aria-label="Sposta giù" disabled={last} onClick={() => onMove(1)}><ArrowDown size={15} /></button>
                        <button type="button" title="Togli" aria-label="Togli" onClick={onRemove}><Trash2 size={15} /></button>
                    </div>
                </div>
                {open && (
                    <div className="sq-step-body">
                        <label className="cm-label" htmlFor={`sq-s-${step.id}`}>Oggetto</label>
                        <FieldText id={`sq-s-${step.id}`} single value={step.subject} placeholder={index ? 'Vuoto = risponde all\'email prima' : ''} onChange={subject => set({ subject })} />
                        <label className="cm-label" htmlFor={`sq-b-${step.id}`}>Testo</label>
                        <MailEditor id={`sq-b-${step.id}`} body={step.body} files={step.attachments || []} docs={docs} placeholder="Scrivi… ( [ per inserire un dato del cliente )" onChange={set}
                            ai={{ subject: step.subject, askSubject: !index, previous: before?.body, about: index ? `${index + 1}ª email di una sequenza, ${step.days} giorni dopo <precedente> senza risposta` : 'prima email di una sequenza' }} />
                        <select className="cm-field cm-pick sq-from" value="" aria-label="Copia da un modello" onChange={e => { const t = templates.find(x => x.id === e.target.value); set({ subject: t.subject, body: t.body, attachments: t.attachments || [] }); }}>
                            <option value="" disabled>Copia da un modello…</option>
                            {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                        </select>
                    </div>
                )}
            </section>
        </>
    );
}

function Editor({ sequence, templates, docs, running, onChange, onStart, onCopy, onDelete, onBack }) {
    const [openId, setOpenId] = useState(() => (sequence.steps.length === 1 && !sequence.steps[0].body ? sequence.steps[0].id : ''));
    const { steps } = sequence;
    const set = changes => onChange({ ...sequence, ...changes });
    const problem = sequenceProblem(sequence);
    const add = () => { const s = newStep(steps.length ? 3 : 0); set({ steps: [...steps, s] }); setOpenId(s.id); };
    // I giorni di attesa restano al loro posto: si scambiano le email, non le distanze
    const move = (i, by) => {
        const next = [...steps];
        [next[i], next[i + by]] = [{ ...steps[i + by], days: steps[i].days }, { ...steps[i], days: steps[i + by].days }];
        set({ steps: next });
    };
    const remove = i => set({ steps: steps.filter((_, x) => x !== i).map((s, x) => (x && !s.days ? { ...s, days: 3 } : s)) });
    return (
        <div className="sq">
            <div className="sq-top">
                <button type="button" className="mb-icon" aria-label="Torna alle sequenze" title="Torna alle sequenze" onClick={onBack}><ChevronLeft size={20} /></button>
                <input className="cm-field sq-name" value={sequence.name} aria-label="Nome della sequenza" placeholder="Nome della sequenza" autoFocus={!sequence.name} onChange={e => set({ name: e.target.value })} />
                <button type="button" className="btn btn-primary" disabled={!!problem} title={problem} onClick={onStart}><Send size={15} /> Avvia</button>
            </div>
            {steps.map((s, i) => (
                <StepCard key={s.id} step={s} before={steps[i - 1]} index={i} last={i === steps.length - 1} open={openId === s.id} templates={templates} docs={docs} onOpen={() => setOpenId(openId === s.id ? '' : s.id)}
                    onChange={next => set({ steps: steps.map(x => (x.id === s.id ? next : x)) })} onMove={by => move(i, by)} onRemove={() => remove(i)} />
            ))}
            <button type="button" className="btn btn-secondary btn-sm sq-add" onClick={add}><Plus size={15} /> Aggiungi un&apos;email</button>
            <div className="sq-options">
                <label className="cm-check"><input type="checkbox" checked={sequence.stopOnReply} onChange={e => set({ stopOnReply: e.target.checked })} /> Si ferma se il cliente risponde</label>
                <label>Ora di invio <input className="cm-field" type="time" value={sequence.time} onChange={e => { if (e.target.value) set({ time: e.target.value }); }} /></label>
            </div>
            <div className="ml-actions">
                <button type="button" className="cm-link muted" onClick={onCopy}><Copy size={13} /> Duplica</button>
                <ConfirmLink label="Elimina sequenza" confirm="Elimina davvero" onConfirm={onDelete} />
                <span className="cm-saved">{problem || `Si salva da sola${running ? '. Quelle già avviate restano com\'erano' : ''}`}</span>
            </div>
        </div>
    );
}

// ── Avvio su uno o più clienti ──

function StartForm({ sequence, customers, settings, busyIds, state, onDone, onBack, onOpenAccount, onUpdateCustomer, onCustomizeQuote }) {
    const [quoting, setQuoting] = useState(''); // cliente a cui creare il preventivo che manca
    const [chosen, setChosen] = useState([]);
    const [query, setQuery] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const { account, now, tz } = state;
    const problems = useMemo(() => new Map(customers.map(c => [c.id, busyIds.has(String(c.id)) ? 'ha già una sequenza in corso' : customerProblem(sequence, { customer: c, account, now, tz })])), [customers, busyIds, sequence, account, now, tz]);
    const noQuote = c => sendsQuote(sequence) && !busyIds.has(String(c.id)) && !!c.email && !customerQuote(c);
    const rank = c => (!problems.get(c.id) ? 0 : noQuote(c) ? 1 : 2);
    const words = query.trim().toLowerCase();
    const list = customers.filter(c => !words || `${c.name} ${c.company} ${c.email}`.toLowerCase().includes(words))
        .sort((a, b) => rank(a) - rank(b) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    const toggle = id => setChosen(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
    const unable = !account.ready ? 'Per avviarla collega Gmail.' : sequence.stopOnReply && !account.canRead ? 'Ricollega Gmail: senza leggere le risposte la sequenza non saprebbe quando fermarsi.' : '';
    const start = async () => {
        setBusy(true);
        setError('');
        try { onDone(await startSequence(sequence, customers.filter(c => chosen.includes(c.id)))); } catch (e) { setError(e.message); setBusy(false); }
    };
    const first = customers.find(c => c.id === chosen[0]);
    const target = customers.find(c => c.id === quoting);
    if (target) {
        return (
            <div className="sq">
                <QuickQuote customer={target} settings={settings} label="Crea" onUpdateCustomer={onUpdateCustomer} onCustomize={onCustomizeQuote}
                    onCancel={() => setQuoting('')} onReady={updated => { setQuoting(''); if (!customerProblem(sequence, { customer: updated, account, now, tz })) toggle(target.id); }} />
            </div>
        );
    }
    return (
        <div className="sq">
            <div className="sq-top">
                <button type="button" className="mb-icon" aria-label="Indietro" title="Indietro" onClick={onBack}><ChevronLeft size={20} /></button>
                <h3>A chi mandi «{sequence.name || 'Senza nome'}»?</h3>
            </div>
            {unable && <div className="cm-missing" role="status">{unable} <button type="button" className="cm-link" onClick={onOpenAccount}>Apri Casella</button></div>}
            <div className="mb-search sq-search"><label><Search size={16} aria-hidden="true" /><input type="search" value={query} placeholder="Cerca un cliente" aria-label="Cerca un cliente" onChange={e => setQuery(e.target.value)} /></label></div>
            <div className="sq-people">
                {list.map(c => {
                    const problem = problems.get(c.id);
                    return (
                        <label key={c.id} className={!problem ? '' : noQuote(c) ? 'fix' : 'off'}>
                            <input type="checkbox" disabled={!!problem} checked={chosen.includes(c.id)} onChange={() => toggle(c.id)} />
                            <i><CustomerLogo customer={c} letters={2} /></i>
                            <span><b>{nameOf(c)}</b><small>{problem || c.email}</small></span>
                            {problem && noQuote(c) && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setQuoting(c.id)}>Crea preventivo</button>}
                        </label>
                    );
                })}
                {!list.length && <p className="mb-empty">Nessun cliente trovato.</p>}
            </div>
            <h4>{first ? `Cosa riceve ${nameOf(first)}` : 'Cosa parte e quando'}</h4>
            <SequencePlan sequence={sequence} customer={first} account={account} now={now} tz={tz} />
            {error && <div className="cm-error" role="alert">{error}</div>}
            <div className="sq-go">
                <button type="button" className="btn btn-primary" disabled={busy || !chosen.length || !!unable} onClick={start}><Send size={16} /> {chosen.length > 1 ? `Avvia per ${people(chosen.length)}` : 'Avvia'}</button>
                <span>{sequence.stopOnReply ? 'Le email partono da sole e si fermano se risponde.' : 'Le email partono da sole, anche se risponde.'}</span>
            </div>
        </div>
    );
}

// ── Elenco ──

const RECENT = 20;

export default function MailSequences({ sequences, templates, settings, state, customers, onUpdateCustomer, onCustomizeQuote, onChange, onOpenCustomer, onOpenAccount }) {
    const [view, setView] = useState({ name: 'list' }); // { name: 'list' | 'edit' | 'start', id, back }
    const [result, setResult] = useState(null);
    const byId = useMemo(() => new Map(customers.map(c => [String(c.id), c])), [customers]);
    const reachable = useMemo(() => customers.filter(c => !c.archivedAt), [customers]);
    const runs = useMemo(() => runsOf(state.items), [state.items]);
    const active = runs.filter(r => r.status === 'active').sort((a, b) => needsYou(b.next) - needsYou(a.next) || String(a.next.sendAt).localeCompare(String(b.next.sendAt)));
    const ended = runs.filter(r => r.status !== 'active').slice(0, RECENT);
    const busyIds = useMemo(() => new Set(runs.filter(r => r.status === 'active').map(r => r.customerId)), [runs]);
    const current = sequences.find(s => s.id === view.id);
    const examples = DEFAULT_SEQUENCES.filter(d => !sequences.some(s => s.id === d.id));
    const list = () => setView({ name: 'list' });
    const put = sequence => { onChange([...sequences, sequence]); setResult(null); setView({ name: 'edit', id: sequence.id }); };

    if (view.name === 'edit' && current) {
        return (
            <Editor key={current.id} sequence={current} templates={templates} docs={settings?.mailDocs} running={active.some(r => r.sequenceId === current.id)}
                onChange={next => onChange(sequences.map(s => (s.id === next.id ? next : s)))} onBack={list} onStart={() => setView({ name: 'start', id: current.id, back: 'edit' })}
                onCopy={() => put({ ...current, id: generateId(), name: `${current.name || 'Senza nome'} (copia)`, steps: current.steps.map(s => ({ ...s, id: generateId() })) })}
                onDelete={() => { onChange(sequences.filter(s => s.id !== current.id)); list(); }}
            />
        );
    }
    if (view.name === 'start' && current) {
        return (
            <StartForm sequence={current} customers={reachable} settings={settings} onUpdateCustomer={onUpdateCustomer} onCustomizeQuote={onCustomizeQuote} busyIds={busyIds} state={state} onOpenAccount={onOpenAccount}
                onBack={() => setView({ name: view.back || 'list', id: current.id })} onDone={r => { setResult({ ...r, name: current.name }); list(); }} />
        );
    }
    const row = run => <SequenceRun key={run.id} run={run} title={nameOf(byId.get(run.customerId))} tz={state.tz} onOpen={byId.has(run.customerId) ? () => onOpenCustomer(byId.get(run.customerId)) : undefined} />;
    return (
        <div className="sq">
            {result && (
                <div className={`ml-message ${result.started.length ? 'ok' : 'bad'} sq-result`} role="status">
                    {result.started.length ? `«${result.name}» avviata per ${people(result.started.length)}.` : `«${result.name}» non è partita.`}
                    {result.skipped.map(s => <div key={s.customerId}>{nameOf(byId.get(String(s.customerId)))}: {s.reason}</div>)}
                </div>
            )}
            <p className="sq-intro">Scrivi le email una volta, scegli i giorni tra una e l&apos;altra e avviale sui clienti: partono da sole.</p>
            {sequences.map(s => {
                const count = active.filter(r => r.sequenceId === s.id).length;
                const problem = sequenceProblem(s);
                return (
                    <article key={s.id} className="sq-card">
                        <div><b>{s.name || 'Senza nome'}</b><p>{aboutSequence(s)}{count > 0 && ` · in corso con ${people(count)}`}</p>{problem && <p className="bad">Da completare. {problem}</p>}</div>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setResult(null); setView({ name: 'edit', id: s.id }); }}>Modifica</button>
                        <button type="button" className="btn btn-primary btn-sm" disabled={!!problem} onClick={() => { setResult(null); setView({ name: 'start', id: s.id }); }}>Avvia</button>
                    </article>
                );
            })}
            <div className="ml-actions sq-new">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => put(newSequence())}><Plus size={15} /> Nuova sequenza</button>
                {examples.length > 0 && (
                    <select className="cm-field cm-pick" value="" aria-label="Aggiungi un esempio" onChange={e => { onChange([...sequences, examples.find(s => s.id === e.target.value)]); setResult(null); }}>
                        <option value="" disabled>Aggiungi un esempio…</option>
                        {examples.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                )}
            </div>
            {active.length > 0 && <><h4>In corso ({active.length})</h4>{active.map(row)}</>}
            {ended.length > 0 && <><h4>Finite</h4>{ended.map(row)}</>}
        </div>
    );
}
