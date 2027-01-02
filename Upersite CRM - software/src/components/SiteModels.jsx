import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ListChecks, Network } from 'lucide-react';
import SiteChecklist from './SiteChecklist';
import { addMissing, checklistOf, defaultSteps, freshSteps } from '../utils/siteSteps';
import { copyMap, emptyMap, structuresOf } from '../utils/siteMap';
import { templatesOf } from '../utils/mailTemplates';
import { generateId } from '../utils/ids';
import './Site.css';

const SiteStructure = lazy(() => import('./SiteStructure'));

export default function SiteModels({ settings, updateSettings, customers, onAssign, onOpenCustomer, onClose }) {
    const [steps, setSteps] = useState(() => checklistOf(settings));
    const [list, setList] = useState(() => structuresOf(settings));
    const [id, setId] = useState('steps');
    const [assigning, setAssigning] = useState(false);
    const current = list.find(s => s.id === id);

    const closeRef = useRef(onClose);
    useEffect(() => { closeRef.current = onClose; });
    useEffect(() => {
        const key = e => { if (e.key === 'Escape' && !document.fullscreenElement) closeRef.current(); };
        window.addEventListener('keydown', key);
        return () => window.removeEventListener('keydown', key);
    }, []);

    const saveSteps = next => { setSteps(next); updateSettings({ siteChecklist: next }); };
    const saveList = next => { setList(next); updateSettings({ siteStructures: next }); };
    const create = (name, map) => { const s = { id: generateId(), name, map }; saveList([...list, s]); setId(s.id); setAssigning(false); };
    const rename = () => { const name = prompt('Nome della struttura', current.name); if (name?.trim()) saveList(list.map(s => (s.id === id ? { ...s, name: name.trim().slice(0, 80) } : s))); };
    const remove = () => { if (confirm(`Eliminare il modello «${current.name}»? I clienti che la usano tengono la loro copia.`)) { saveList(list.filter(s => s.id !== id)); setId('steps'); } };
    const pick = next => { setId(next); setAssigning(false); };

    return (
        <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
            <div className="st-models" role="dialog" aria-modal="true" aria-label="Modelli dei siti">
                <header><h2>Modelli dei siti</h2><button type="button" className="btn btn-ghost btn-icon" aria-label="Chiudi" onClick={onClose}>✕</button></header>
                <nav>
                    <span className="st-menu-head">Checklist</span>
                    <button type="button" className={id === 'steps' ? 'on' : ''} onClick={() => pick('steps')}><ListChecks size={15} aria-hidden="true" /> Checklist modello</button>
                    <span className="st-menu-head">Strutture</span>
                    {list.map(s => <button key={s.id} type="button" className={id === s.id ? 'on' : ''} onClick={() => pick(s.id)}><Network size={15} aria-hidden="true" /> {s.name}</button>)}
                    <button type="button" className="st-add" onClick={() => create('Nuova struttura', emptyMap())}>+ Nuova struttura</button>
                </nav>
                <main className="st">
                    <div className="st-model-head">
                        <strong>{current ? current.name : 'Checklist modello'}</strong>
                        <span className="st-grow" />
                        {current && <button type="button" className="st-btn" onClick={rename}>Rinomina</button>}
                        {current && <button type="button" className="st-btn" onClick={() => create(`${current.name} (copia)`, copyMap(current.map))}>Duplica</button>}
                        {current && <button type="button" className="st-btn danger" onClick={remove}>Elimina</button>}
                        <button type="button" className="btn btn-primary btn-sm" disabled={current ? !current.map.items.length : !steps.length} onClick={() => setAssigning(!assigning)}>Assegna a un cliente</button>
                    </div>
                    {assigning && <Assign key={id} customers={customers} kind={current ? 'siteMap' : 'siteSteps'} onOpenCustomer={onOpenCustomer}
                        onAssign={c => {
                            if (current) { onAssign(c.id, { siteMap: copyMap(current.map) }); return 'Assegnata a'; }
                            if (!c.siteSteps?.length) { onAssign(c.id, { siteSteps: freshSteps(steps) }); return 'Assegnata a'; }
                            const next = addMissing(c.siteSteps, steps);
                            if (next.added) onAssign(c.id, { siteSteps: next.steps });
                            return next.added ? `${next.added === 1 ? '1 step aggiunto' : `${next.added} step aggiunti`} a` : 'Ha già tutti gli step:';
                        }} />}
                    {current ? (
                        <Suspense fallback={<div className="st-empty">Carico…</div>}>
                            <SiteStructure key={id} model map={current.map} name={current.name} onChange={map => saveList(list.map(s => (s.id === id ? { ...s, map } : s)))} />
                        </Suspense>
                    ) : (
                        <SiteChecklist model steps={steps} onChange={saveSteps} name="modello" templates={templatesOf(settings)}
                            tools={[{ heading: 'Modello' }, { label: 'Rimetti quella iniziale', danger: true, onPick: () => { if (confirm('La tua checklist modello viene sostituita da quella iniziale. Continuare?')) saveSteps(defaultSteps()); } }]} />
                    )}
                </main>
            </div>
        </div>
    );
}

function Assign({ customers, kind, onAssign, onOpenCustomer }) {
    const [text, setText] = useState('');
    const [given, setGiven] = useState(null);
    const has = c => (kind === 'siteMap' ? !!c.siteMap?.items?.length : !!c.siteSteps?.length);
    const query = text.trim().toLowerCase();
    const found = customers.filter(c => !query || `${c.name} ${c.company || ''}`.toLowerCase().includes(query)).slice(0, 8);
    const give = c => {
        if (kind === 'siteMap' && has(c) && !confirm(`${c.name} ha già una struttura: la sostituisco, con i suoi progressi?`)) return;
        setGiven({ customer: c, text: onAssign(c) });
    };
    if (given) return <div className="st-assign"><span>{given.text} <b>{given.customer.name}</b></span><button type="button" className="st-btn" onClick={() => onOpenCustomer(given.customer)}>Apri la scheda</button><button type="button" className="st-btn" onClick={() => setGiven(null)}>Un altro cliente</button></div>;
    return (
        <div className="st-assign">
            <input className="input" autoFocus aria-label="Cerca il cliente" placeholder="Cerca il cliente" value={text} onChange={e => setText(e.target.value)} />
            {found.map(c => <button key={c.id} type="button" className="st-btn" onClick={() => give(c)}>{c.name}{!has(c) ? '' : kind === 'siteMap' ? ' · ne ha già una' : ' · aggiungi gli step nuovi'}</button>)}
            {!found.length && <span className="st-hint">Nessun cliente</span>}
        </div>
    );
}
