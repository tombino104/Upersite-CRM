import { useMemo, useState } from 'react';
import FLOW_CSS from './flowCss';
import FlowEditor from './FlowEditor';
import FlowRun from './FlowRun';
import { flowCall, useFlows } from '../../utils/flowsClient';
import { blockText, blocksProblem, copyBlocks, flowProblems, isAutomatic, needsYou, startText } from '../../utils/flows';
import { templatesOf } from '../../utils/mailTemplates';

const usable = (workflows, templates) => workflows.filter(w => Array.isArray(w.blocks) && w.start?.type !== 'time' && !flowProblems(w, templates).length);

// Nuovo cliente: quale workflow parte appena lo aggiungi
export function FlowForNew({ workflows, settings, value, onChange }) {
    const list = usable(workflows, templatesOf(settings));
    const own = list.filter(w => w.start.type === 'created' && w.enabled !== false);
    const manual = list.filter(w => !own.includes(w));
    if (!list.length) return null;
    return (
        <div className="ff-new">
            <style>{FLOW_CSS}</style>
            {manual.length > 0 && (
                <label>
                    Quando lo aggiungi, avvia
                    <select className="fe-in" value={value} onChange={e => onChange(e.target.value)}>
                        <option value="">nessun workflow</option>
                        {manual.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                    </select>
                </label>
            )}
            {own.length > 0 && <small>{own.map(w => `«${w.name}»`).join(', ')} {own.length > 1 ? 'partono' : 'parte'} da solo.</small>}
        </div>
    );
}

// Scheda "Workflow" del cliente: quelli in corso e quelli che si possono applicare
export default function CustomerFlows({ customer, workflows, settings, tags, onGoTo, onOpenFlows }) {
    const { state, error } = useFlows(customer.id);
    const [custom, setCustom] = useState(null); // { flow, blocks } da personalizzare prima di avviare
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState('');
    const templates = useMemo(() => templatesOf(settings), [settings]);
    const runs = state?.runs || [];
    const open = runs.filter(r => r.status === 'active' || r.status === 'paused').sort((a, b) => needsYou(b) - needsYou(a));
    const ended = runs.filter(r => !open.includes(r));
    const list = usable(workflows, templates).filter(w => !open.some(r => r.workflowId === w.id)).sort((a, b) => isAutomatic(a) - isAutomatic(b));

    const start = async (flow, blocks) => {
        setBusy(true);
        setProblem('');
        try {
            await flowCall('start', { workflowId: flow.id, name: flow.name, blocks, customerIds: [customer.id] });
            setCustom(null);
        } catch (e) { setProblem(e.message); } finally { setBusy(false); }
    };
    const common = { customer, templates, tags, tz: state?.tz, onGoTo, onMail: () => onGoTo('mail') };

    return (
        <div className="ff">
            <style>{FLOW_CSS}</style>
            {(error || problem) && <p className="fr-error" role="alert">{problem || error}</p>}
            {open.map(run => <FlowRun key={run.id} run={run} open {...common} />)}

            {custom ? (
                <section className="fr">
                    <h4>«{custom.flow.name}», solo per {customer.name || 'questo cliente'}</h4>
                    <FlowEditor blocks={custom.blocks} onChange={blocks => setCustom({ ...custom, blocks })} templates={templates} tags={tags} showProblems />
                    <div className="fr-actions">
                        <button type="button" className="btn btn-sm btn-primary" disabled={busy || !custom.blocks.length || !!blocksProblem(custom.blocks, templates)} onClick={() => start(custom.flow, custom.blocks)}>Avvia</button>
                        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setCustom(null)}>Annulla</button>
                    </div>
                </section>
            ) : (
                <section className="ff-apply">
                    <h4>{open.length ? 'Applicane un altro' : 'Applica un workflow'}</h4>
                    {customer.archivedAt ? <p className="ff-note">Il cliente è archiviato: ripristinalo per applicargli un workflow.</p> : list.map(flow => (
                        <div key={flow.id} className="ff-row">
                            <div><b>{flow.name}</b><span>{flow.blocks.map(b => blockText(b, templates)).join(' → ')}</span></div>
                            <button type="button" className="fe-link" onClick={() => setCustom({ flow, blocks: copyBlocks(flow.blocks) })}>Personalizza</button>
                            <button type="button" className="btn btn-sm btn-primary" disabled={busy || !state} title={startText(flow.start)} onClick={() => start(flow, flow.blocks)}>Applica</button>
                        </div>
                    ))}
                    {!list.length && !customer.archivedAt && <p className="ff-note">{open.length ? 'Gli altri workflow che hai sono già in corso o da completare.' : 'Non hai ancora workflow pronti. Ne prepari uno e poi lo applichi a tutti i clienti che vuoi.'}</p>}
                    {onOpenFlows && <button type="button" className="fe-link" onClick={onOpenFlows}>{list.length || open.length ? 'Crea o modifica i workflow' : 'Crea il primo'}</button>}
                </section>
            )}

            {ended.length > 0 && (
                <details className="ff-ended">
                    <summary>Finiti ({ended.length})</summary>
                    {ended.map(run => <FlowRun key={run.id} run={run} {...common} />)}
                </details>
            )}
        </div>
    );
}
