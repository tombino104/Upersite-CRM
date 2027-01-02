import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, GripVertical, Mail, MoreHorizontal, Plus, Send, Sparkles, Undo2 } from 'lucide-react';
import { addAfter, addInside, allSteps, changeStep, dropStep, indentStep, isDone, isSkipped, keepMails, leavesOf, markMail, skipStep, markStep, moveStep, newStep, nextStep, outdentStep, removeStep, stepsFromMarkdown, stepsProgress, stepsToMarkdown } from '../utils/siteSteps';
import { askSteps } from '../utils/siteAI';
import { download } from '../utils/siteFiles';
import { useUndo } from '../utils/useUndo';
import { Ring, SiteAsk, SiteImport, SiteMenu } from './SiteParts';

const day = iso => (iso ? new Date(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }) : '');
const LONG = 30;
const firstClosed = steps => {
    const now = nextStep(steps);
    const has = s => s.id === now?.id || s.steps.some(has);
    const parents = allSteps(steps).filter(s => s.steps.length);
    return parents.filter(s => (leavesOf(steps).length > LONG ? !has(s) : isDone(s))).map(s => s.id);
};
const linksIn = text => [...new Set(String(text).match(/https?:\/\/[^\s)<>"'`]+/g) || [])].map(url => url.replace(/[.,;:]+$/, ''));
const howMany = n => (n === 1 ? '1 step' : `${n} step`);

export default function SiteChecklist({ steps, onChange, templates, sentItems = [], onWrite, name, model = false, tools = [] }) {
    const { change, undo, canUndo } = useUndo(steps, onChange);
    const [adding, setAdding] = useState(null);
    const [openId, setOpenId] = useState(null);
    const [closed, setClosed] = useState(() => firstClosed(steps));
    const [hideDone, setHideDone] = useState(false);
    const [asking, setAsking] = useState(false);
    const [importing, setImporting] = useState(false);
    const [dragId, setDragId] = useState(null);
    const [overId, setOverId] = useState(null);
    const list = useRef(null);
    const latest = useRef({ change, steps });
    useEffect(() => { latest.current = { change, steps }; });

    const total = stepsProgress(steps);
    const next = nextStep(steps);
    const names = Object.fromEntries((templates || []).map(t => [t.id, t.name]));

    const show = id => {
        const above = allSteps(steps).filter(s => s.id === id || allSteps(s.steps).some(x => x.id === id)).map(s => s.id);
        setClosed(ids => ids.filter(x => !above.includes(x)));
        setTimeout(() => {
            const row = list.current?.querySelector(`[data-step="${CSS.escape(id)}"]`);
            row?.scrollIntoView({ block: 'center', behavior: 'smooth' });
            row?.classList.add('flash');
            setTimeout(() => row?.classList.remove('flash'), 1200);
        }, 50);
    };
    const link = (step, mail) => {
        const linked = changeStep(steps, step.id, s => ({ ...s, mail }));
        const sent = mail && !model && sentItems.find(i => i.status === 'sent' && i.templateId === mail);
        change(sent && !isDone(step) ? changeStep(linked, step.id, s => markMail([s], mail, sent.sentAt)[0]) : linked);
    };
    const commit = (text, where, go) => {
        if (!text.trim()) { setAdding(null); return; }
        const step = newStep(text);
        change(where.after ? addAfter(steps, where.after, step) : where.inside ? addInside(steps, where.inside, step) : [...steps, step]);
        setAdding(go ? { after: step.id } : null);
    };
    const draft = where => <Draft key={`${where.after || ''}-${where.inside || ''}`} onCommit={(text, go) => commit(text, where, go)} onCancel={() => setAdding(null)} />;

    const ctx = {
        model, names, templates, closed,
        fold: id => setClosed(ids => (ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id])),
        skip: s => change(skipStep(steps, s.id, !s.skip)), openId, setOpenId, adding, setAdding, draft, hideDone, onWrite, dragId, overId,
        rename: (s, text) => change(text.trim() ? changeStep(steps, s.id, x => ({ ...x, text: text.trim() })) : steps),
        tick: s => change(markStep(steps, s.id, !isDone(s))),
        note: (s, note) => change(changeStep(steps, s.id, x => ({ ...x, note }))),
        link,
        remove: s => { setOpenId(null); change(removeStep(steps, s.id)); },
        move: (s, by) => change(moveStep(steps, s.id, by)),
        indent: s => change(indentStep(steps, s.id)),
        outdent: s => change(outdentStep(steps, s.id)),
        drag: s => ({
            onDragStart: e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', s.id); setDragId(s.id); },
            onDragEnd: () => { setDragId(null); setOverId(null); },
        }),
        drop: s => ({
            onDragOver: e => { if (dragId) { e.preventDefault(); e.stopPropagation(); if (overId !== s.id) setOverId(s.id); } },
            onDrop: e => { e.preventDefault(); e.stopPropagation(); if (dragId) change(dropStep(steps, dragId, s.id)); setDragId(null); setOverId(null); },
        }),
    };

    return (
        <div className="st-list" ref={list}>
            <div className="st-bar">
                <button type="button" className="st-btn" onClick={() => setAsking(!asking)} aria-pressed={asking}><Sparkles size={14} aria-hidden="true" /> AI</button>
                <button type="button" className="st-icon" title="Annulla" aria-label="Annulla" disabled={!canUndo} onClick={undo}><Undo2 size={16} /></button>
                {!model && <label className="st-check"><input type="checkbox" checked={hideDone} onChange={e => setHideDone(e.target.checked)} /> Nascondi i fatti</label>}
                <span className="st-grow" />
                <SiteMenu label="Altro" right items={[
                    { label: 'Incolla una lista (Obsidian, Markdown)', onPick: () => setImporting(true) },
                    { label: 'Esporta in Markdown', disabled: !steps.length, onPick: () => download(`${stepsToMarkdown(steps)}\n`, `checklist - ${name}.md`, 'text/markdown') },
                    { label: 'Apri tutto', disabled: !closed.length, onPick: () => setClosed([]) },
                    { label: 'Chiudi tutto', disabled: !steps.length, onPick: () => setClosed(allSteps(steps).filter(s => s.steps.length).map(s => s.id)) },
                    ...(typeof tools === 'function' ? tools(change) : tools),
                ]} />
            </div>
            {asking && <SiteAsk placeholder="Es. aggiungi gli step per un e-commerce" onClose={() => setAsking(false)} onAsk={async (text, signal) => latest.current.change(await askSteps(() => latest.current.steps, text, signal))} />}
            {importing && (
                <SiteImport title="Incolla una lista" accept=".md,.txt,text/markdown,text/plain" onClose={() => setImporting(false)}
                    hint="Apri la nota in Obsidian, seleziona tutto, copia e incolla qui. I titoli diventano step, le voci sotto diventano sottostep."
                    count={text => { const found = stepsFromMarkdown(text); return found.length ? `${howMany(found.length)}, ${allSteps(found).length - found.length} sottostep` : 'Nessuna voce trovata'; }}
                    actions={[
                        { label: steps.length ? 'Sostituisci' : 'Usa questa lista', onPick: text => { const found = stepsFromMarkdown(text); if (!found.length) throw new Error('Nessuna voce trovata.'); const next = keepMails(found, steps); change(next); setClosed(firstClosed(next)); } },
                        ...(steps.length ? [{ label: 'Aggiungi in fondo', onPick: text => { const found = stepsFromMarkdown(text); if (!found.length) throw new Error('Nessuna voce trovata.'); change([...steps, ...found]); setClosed(ids => [...ids, ...firstClosed(found)]); } }] : []),
                    ]} />
            )}

            {!model && steps.length > 0 && (
                <div className="st-progress">
                    <div className="st-progress-top">
                        <strong>{total.percent}%</strong>
                        <span className="st-track"><span style={{ width: `${total.percent}%` }} /></span>
                        <span className="st-hint">{total.done} di {total.total}</span>
                    </div>
                    <div className="st-pipe">
                        {steps.filter(s => !isSkipped(s)).map(s => {
                            const p = s.steps.length ? stepsProgress(s.steps).percent : isDone(s) ? 100 : 0;
                            const here = next && (s.id === next.id || allSteps(s.steps).some(x => x.id === next.id));
                            return <button key={s.id} type="button" className={here ? 'here' : ''} title={s.text} onClick={() => show(s.id)}><Ring percent={p} /><span>{s.text}</span></button>;
                        })}
                    </div>
                    <button type="button" className="st-next" onClick={() => next && show(next.id)} disabled={!next}>{next ? <>Adesso: <b>{next.text}</b></> : 'Tutto fatto'}</button>
                </div>
            )}

            {steps.filter(s => !hideDone || !(isDone(s) || isSkipped(s))).map(s => (
                <section key={s.id} className={`st-card${!model && (isDone(s) || isSkipped(s)) ? ' done' : ''}${overId === s.id ? ' over' : ''}`} {...ctx.drop(s)}>
                    <Row step={s} ctx={ctx} top />
                    {!closed.includes(s.id) && <Inside step={s} ctx={ctx} />}
                    {adding?.after === s.id && draft(adding)}
                </section>
            ))}
            {adding?.end ? draft(adding) : <button type="button" className="st-add big" onClick={() => setAdding({ end: true })}><Plus size={15} aria-hidden="true" /> Step</button>}
        </div>
    );
}

function Inside({ step, ctx }) {
    const shown = step.steps.filter(s => !ctx.hideDone || !(isDone(s) || isSkipped(s)));
    return (
        <div className="st-inside">
            {shown.map(s => (
                <div key={s.id} className={ctx.overId === s.id ? 'over' : ''} {...ctx.drop(s)}>
                    <Row step={s} ctx={ctx} />
                    {((s.steps.length > 0 && !ctx.closed.includes(s.id)) || ctx.adding?.inside === s.id) && <Inside step={s} ctx={ctx} />}
                    {ctx.adding?.after === s.id && ctx.draft(ctx.adding)}
                </div>
            ))}
            {ctx.adding?.inside === step.id ? ctx.draft(ctx.adding) : <button type="button" className="st-add" onClick={() => ctx.setAdding({ inside: step.id })}><Plus size={13} aria-hidden="true" /> Sottostep</button>}
        </div>
    );
}

function Row({ step, ctx, top = false }) {
    const done = isDone(step);
    const skipped = !ctx.model && isSkipped(step);
    const closed = ctx.closed.includes(step.id);
    const links = linksIn(`${step.text} ${step.note}`);
    const part = step.steps.length ? stepsProgress(step.steps) : null;
    const open = ctx.openId === step.id;
    return (
        <>
            <div className={`st-step${top ? ' top' : ''}${!ctx.model && done ? ' done' : ''}${skipped ? ' skip' : ''}${ctx.dragId === step.id ? ' drag' : ''}`} data-step={step.id}>
                <span className="st-grip" draggable title="Trascina per spostare" {...ctx.drag(step)}><GripVertical size={14} aria-hidden="true" /></span>
                {skipped ? <span className="st-tick off" aria-hidden="true">–</span> : !ctx.model && <button type="button" role="checkbox" aria-checked={done} aria-label={step.text} className={`st-tick${done ? ' on' : part?.done ? ' part' : ''}`} onClick={() => ctx.tick(step)}>{done && <Check size={top ? 16 : 13} strokeWidth={3} aria-hidden="true" />}</button>}
                <Text value={step.text} onSave={text => ctx.rename(step, text)} onNext={() => ctx.setAdding(top ? { inside: step.id } : { after: step.id })} onIndent={() => ctx.indent(step)} onOutdent={() => ctx.outdent(step)} />
                {step.mail && (ctx.onWrite && !done && !skipped
                    ? <button type="button" className="st-mail" title={`Scrivi l'email «${ctx.names[step.mail] || 'modello eliminato'}»`} onClick={() => ctx.onWrite(step.mail)}><Send size={12} aria-hidden="true" /> Scrivi</button>
                    : <span className="st-mail off" title={`Si segna quando parte l'email «${ctx.names[step.mail] || 'modello eliminato'}»`}><Mail size={12} aria-hidden="true" /></span>)}
                {skipped && <span className="st-hint st-count">non serve</span>}
                {part && ctx.model && closed && <span className="st-hint st-count">{part.total}</span>}
                {part && !ctx.model && !skipped && <span className="st-hint st-count">{part.done}/{part.total}</span>}
                {!part && !ctx.model && !skipped && done && step.doneAt && <span className="st-hint st-count">{day(step.doneAt)}</span>}
                <button type="button" className="st-icon" aria-label={`Opzioni di ${step.text}`} title="Opzioni" aria-expanded={open} onClick={() => ctx.setOpenId(open ? null : step.id)}><MoreHorizontal size={16} /></button>
                {(top || part) && <button type="button" className="st-icon" aria-label={`${closed ? 'Apri' : 'Chiudi'} ${step.text}`} aria-expanded={!closed} onClick={() => ctx.fold(step.id)}>{closed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}</button>}
            </div>
            {step.note && !open && <button type="button" className="st-note" title={step.note} onClick={() => ctx.setOpenId(step.id)}>{step.note}</button>}
            {links.length > 0 && <div className="st-links">{links.map(url => <a key={url} href={url} target="_blank" rel="noreferrer">{url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</a>)}</div>}
            {open && (
                <div className="st-options">
                    <label>Si segna da solo quando parte l'email
                        <select className="input" value={step.mail} onChange={e => ctx.link(step, e.target.value)}>
                            <option value="">Nessuna</option>
                            {step.mail && !ctx.names[step.mail] && <option value={step.mail}>Modello eliminato</option>}
                            {(ctx.templates || []).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                        </select>
                    </label>
                    <Note value={step.note} onSave={note => ctx.note(step, note)} />
                    <div className="st-row">
                        <button type="button" className="st-btn" onClick={() => ctx.move(step, -1)}>Su</button>
                        <button type="button" className="st-btn" onClick={() => ctx.move(step, 1)}>Giù</button>
                        {!top && <button type="button" className="st-btn" onClick={() => ctx.outdent(step)}>Esci di un livello</button>}
                        <button type="button" className="st-btn" onClick={() => ctx.indent(step)}>Metti dentro quello sopra</button>
                        {!top && <button type="button" className="st-btn" onClick={() => { ctx.setOpenId(null); ctx.setAdding({ inside: step.id }); }}>+ Sottostep</button>}
                        {!ctx.model && <button type="button" className="st-btn" onClick={() => { ctx.setOpenId(null); ctx.skip(step); }}>{step.skip ? 'Serve di nuovo' : 'Non serve'}</button>}
                        <span className="st-grow" />
                        <button type="button" className="st-btn danger" onClick={() => ctx.remove(step)}>Elimina</button>
                    </div>
                </div>
            )}
        </>
    );
}

function Text({ value, onSave, onNext, onIndent, onOutdent }) {
    const [draft, setDraft] = useState(null);
    const close = save => { if (draft === null) return; if (save && draft.trim() && draft.trim() !== value) onSave(draft); setDraft(null); };
    if (draft === null) return <button type="button" className="st-text" title="Modifica" onClick={() => setDraft(value)}>{value}</button>;
    return (
        <input className="input st-edit" autoFocus maxLength={500} aria-label="Testo dello step" value={draft} onChange={e => setDraft(e.target.value)} onBlur={() => close(true)}
            onKeyDown={e => {
                if (e.key === 'Escape') { e.stopPropagation(); close(false); }
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) { const same = draft.trim() === value; close(true); if (same) onNext(); }
                if (e.key === 'Tab' && draft.trim() === value) { e.preventDefault(); setDraft(null); if (e.shiftKey) onOutdent(); else onIndent(); }
            }} />
    );
}

function Draft({ onCommit, onCancel }) {
    const [text, setText] = useState('');
    const gone = useRef(false);
    const end = go => { if (gone.current) return; gone.current = true; onCommit(text, go); };
    return (
        <div className="st-step st-draft">
            <input className="input st-edit" autoFocus maxLength={500} aria-label="Nuovo step" placeholder="Scrivi e premi Invio" value={text} onChange={e => setText(e.target.value)} onBlur={() => end(false)}
                onKeyDown={e => {
                    if (e.key === 'Escape') { e.stopPropagation(); gone.current = true; onCancel(); }
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing) end(true);
                }} />
        </div>
    );
}

function Note({ value, onSave }) {
    const [draft, setDraft] = useState(value);
    return (
        <label>Nota
            <textarea className="input" rows={2} maxLength={2000} value={draft} onChange={e => setDraft(e.target.value)} onBlur={() => draft !== value && onSave(draft)} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.blur(); } }} />
        </label>
    );
}
