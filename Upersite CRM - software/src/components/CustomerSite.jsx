import { lazy, Suspense, useEffect, useState } from 'react';
import SiteChecklist from './SiteChecklist';
import { addMissing, checklistOf, cleanSteps, freshSteps, markSentMails, stepsProgress } from '../utils/siteSteps';
import { cleanMap, copyMap, emptyMap, mapProgress, structuresOf } from '../utils/siteMap';
import { templatesOf } from '../utils/mailTemplates';
import { generateId } from '../utils/ids';
import { apiCall } from '../utils/liveClient';
import './Site.css';

const SiteStructure = lazy(() => import('./SiteStructure'));

export default function CustomerSite({ form, isNew, settings, updateSettings, onUpdate, onWrite, onOpenModels }) {
    const hasSteps = Array.isArray(form.siteSteps) && form.siteSteps.length > 0;
    const hasMap = !!form.siteMap?.items?.length;
    const [view, setView] = useState(hasMap && !hasSteps ? 'map' : 'steps');
    const [blank, setBlank] = useState(false);
    const [sent, setSent] = useState([]);
    const [done, setDone] = useState('');
    const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 760px)').matches);
    useEffect(() => {
        const query = window.matchMedia('(max-width: 760px)');
        const change = () => setNarrow(query.matches);
        query.addEventListener('change', change);
        return () => query.removeEventListener('change', change);
    }, []);
    useEffect(() => {
        if (isNew) return undefined;
        let alive = true;
        apiCall(`mail/state?customer=${encodeURIComponent(form.id)}`).then(s => { if (alive) setSent((s.items || []).filter(i => i.status === 'sent')); }, () => {});
        return () => { alive = false; };
    }, [form.id, isNew]);

    const [steps, setSteps] = useSaved(form.siteSteps, cleanSteps, siteSteps => onUpdate({ siteSteps }));
    const [map, setMap] = useSaved(form.siteMap, raw => cleanMap(raw || emptyMap()), siteMap => onUpdate({ siteMap }));
    const name = form.name || 'cliente';
    const modelSteps = checklistOf(settings);
    const structures = structuresOf(settings);
    const fromModel = () => setSteps(markSentMails(freshSteps(modelSteps), sent));
    const say = text => { setDone(text); setTimeout(() => setDone(''), 2500); };
    const keepSteps = () => {
        if (!confirm('Questa checklist diventa il modello per i prossimi clienti. Quella attuale viene sostituita.')) return;
        updateSettings({ siteChecklist: freshSteps(steps) });
        say('Modello aggiornato');
    };
    const keepMap = () => {
        const title = prompt('Nome del modello', `Sito ${name}`);
        if (!title?.trim()) return;
        updateSettings(prev => ({ siteStructures: [...structuresOf(prev), { id: generateId(), name: title.trim(), map: copyMap(map) }] }));
        say('Salvata tra i modelli');
    };

    return (
        <div className="st">
            <div className="st-top" role="tablist" aria-label="Sito">
                <button type="button" role="tab" aria-selected={view === 'steps'} className={view === 'steps' ? 'on' : ''} onClick={() => setView('steps')}>Checklist{hasSteps && <b>{stepsProgress(steps).percent}%</b>}</button>
                <button type="button" role="tab" aria-selected={view === 'map'} className={view === 'map' ? 'on' : ''} onClick={() => setView('map')}>Struttura{hasMap && <b>{mapProgress(map).percent}%</b>}</button>
                {done && <span className="st-hint good" role="status">{done}</span>}
            </div>
            {view === 'steps' ? (!hasSteps && !blank ? (
                <div className="st-empty">
                    <strong>Nessuna checklist</strong>
                    <span>Parti dal tuo modello: poi la cambi come vuoi solo per questo cliente.</span>
                    <div className="st-row">
                        <button type="button" className="btn btn-primary btn-sm" disabled={!modelSteps.length} onClick={fromModel}>Usa il modello ({modelSteps.length} step)</button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setBlank(true)}>Da zero o da Obsidian</button>
                    </div>
                </div>
            ) : (
                <SiteChecklist steps={steps} onChange={setSteps} name={name} templates={templatesOf(settings)} sentItems={sent} onWrite={isNew ? null : onWrite} tools={change => [
                    { heading: 'Modello' },
                    { label: 'Aggiungi gli step nuovi del modello', disabled: !hasSteps, onPick: () => { const next = addMissing(steps, modelSteps); change(markSentMails(next.steps, sent)); say(next.added === 1 ? '1 step aggiunto' : next.added ? `${next.added} step aggiunti` : 'Hai già tutti gli step del modello'); } },
                    !narrow && onOpenModels && { label: 'Modifica il modello per tutti', onPick: onOpenModels },
                    { label: 'Salva come modello', disabled: !hasSteps, onPick: keepSteps },
                    { label: 'Ricomincia dal modello', danger: true, onPick: () => { if (!hasSteps || confirm('Le spunte e le modifiche di questa checklist si perdono. Ricominciare?')) change(markSentMails(freshSteps(modelSteps), sent)); } },
                ]} />
            )) : (
                <Suspense fallback={<div className="st-empty">Carico…</div>}>
                    <SiteStructure map={map} onChange={setMap} name={name} narrow={narrow}
                        starts={structures.map(s => ({ id: s.id, name: s.name, make: () => copyMap(s.map) }))}
                        tools={[{ heading: 'Modello' }, { label: 'Salva tra i modelli', disabled: !hasMap, onPick: keepMap }]} />
                </Suspense>
            )}
        </div>
    );
}

function useSaved(raw, clean, save) {
    const [seen, setSeen] = useState({ raw, value: clean(raw) });
    let { value } = seen;
    if (seen.raw !== raw) {
        value = JSON.stringify(raw) === JSON.stringify(seen.value) ? seen.value : clean(raw);
        setSeen({ raw, value });
    }
    return [value, next => { setSeen({ raw: next, value: next }); save(next); }];
}
