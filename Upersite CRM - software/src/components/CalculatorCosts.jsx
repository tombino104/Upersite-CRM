import { useState } from 'react';
import './CalculatorCosts.css';
import { getCosts, getWorks, getMargin, costTotals, depreciationMonthly, cleanWork, newWorkId, getWorkedHours } from '../utils/calcCosts';

// Impostazioni → Calcolatore: quanto costa un'ora di lavoro, voci «Lavoro e spese in più» e guadagno minimo.
// Ogni modifica si salva uscendo dalla cella; calcEpoch dice al calcolatore aperto di ricaricarsi.

const hint = { fontSize: '0.7rem', color: 'var(--text-tertiary)' };
const euro = (n) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(n);
const th = { textAlign: 'left', padding: '4px var(--cc-gap)', fontWeight: 600 };
const td = { padding: '3px var(--cc-gap)' };

export default function CalculatorCosts({ settings, updateSettings }) {
    const calc = settings.calc || {};
    const costs = getCosts(calc);
    const worked = getWorkedHours();
    const totals = costTotals(worked ? { ...costs, monthlyHours: worked.hours } : costs);
    const works = getWorks(calc);
    const margin = getMargin(calc);

    // I costi vecchi con «Fisso» restano nel file finché l'elenco nuovo non è salvato: qui si salvano sempre insieme
    const save = (patch) => updateSettings({
        calc: { ...calc, costData: costs, works, margin, ...patch },
        calcEpoch: (settings.calcEpoch || 0) + 1,
    });
    const saveCosts = (patch) => save({ costData: { ...costs, ...patch } });
    const replace = (list, i, patch) => list.map((x, j) => (j === i ? { ...x, ...patch } : x));
    const without = (list, i, name) => (confirm(`Eliminare «${name || 'senza nome'}»?`) ? list.filter((_, j) => j !== i) : null);

    const removeWork = (i) => { const next = without(works, i, works[i].name); if (next) save({ works: next }); };
    const removeCost = (key, i) => { const next = without(costs[key], i, costs[key][i].name); if (next) saveCosts({ [key]: next }); };

    return (
        <>
            <details className="detail-group" open>
                <summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: '0.9rem' }}>Lavoro e spese in più ({works.length})</summary>
                <div style={{ ...hint, margin: '6px 0 8px' }}>
                    Voci da aggiungere a un preventivo con un clic: ricerca del materiale, studio, marca da bollo. Con «Sempre» sono già attive in ogni preventivo nuovo.
                </div>
                {works.length > 0 && (
                    <Table head={[['Voce'], ['Ore', 80], ['Spesa €', 90], ['Sempre', 56], ['', 30]]}>
                        {works.map((w, i) => (
                            <tr key={w.id} style={{ borderTop: '1px solid var(--border-light)' }}>
                                <td style={td}><Cell value={w.name} label="Nome della voce" text onSave={name => name && save({ works: replace(works, i, { name }) })} /></td>
                                <td style={td}><Cell value={w.hours} label={`Ore di ${w.name}`} onSave={hours => save({ works: replace(works, i, { hours }) })} /></td>
                                <td style={td}><Cell value={w.cost} label={`Spesa di ${w.name}`} onSave={cost => save({ works: replace(works, i, { cost }) })} /></td>
                                <td style={{ ...td, textAlign: 'center' }}>
                                    <input type="checkbox" checked={w.always} aria-label={`${w.name} sempre attiva`}
                                        onChange={e => save({ works: replace(works, i, { always: e.target.checked }) })} />
                                </td>
                                <td style={td}><RemoveButton name={w.name} onClick={() => removeWork(i)} /></td>
                            </tr>
                        ))}
                    </Table>
                )}
                <AddWork onAdd={w => save({ works: [...works, w] })} />
            </details>

            <details className="detail-group">
                <summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: '0.9rem' }}>
                    Costi dello studio: {euro(totals.hourly)} per ogni ora di lavoro
                </summary>
                <div style={{ ...hint, margin: '6px 0 8px' }}>
                    Le spese di ogni mese divise per le ore che lavori. Questo costo si somma da solo ai preventivi, in base alle ore.
                    I preventivi già salvati non cambiano.
                </div>

                <label className="input-label">Strumenti che si consumano</label>
                <div style={{ ...hint, marginBottom: 4 }}>Costo diviso per i mesi che dura, solo per la parte usata al lavoro.</div>
                <Table head={[['Nome'], ['Costo €', 90], ['Mesi', 70], ['Uso %', 70], ['Al mese', 80, 'cc-wide'], ['', 30]]}>
                    {costs.depreciations.map((d, i) => (
                        <tr key={i} style={{ borderTop: '1px solid var(--border-light)' }}>
                            <td style={td}><Cell value={d.name} label="Nome dello strumento" text onSave={name => saveCosts({ depreciations: replace(costs.depreciations, i, { name }) })} /></td>
                            <td style={td}><Cell value={d.cost} label={`Costo di ${d.name}`} onSave={cost => saveCosts({ depreciations: replace(costs.depreciations, i, { cost }) })} /></td>
                            <td style={td}><Cell value={d.life} label={`Durata in mesi di ${d.name}`} onSave={life => life > 0 && saveCosts({ depreciations: replace(costs.depreciations, i, { life }) })} /></td>
                            <td style={td}><Cell value={d.use} label={`Uso per il lavoro di ${d.name}`} onSave={use => saveCosts({ depreciations: replace(costs.depreciations, i, { use: Math.min(use, 100) }) })} /></td>
                            <td className="cc-wide" style={{ ...td, textAlign: 'right', whiteSpace: 'nowrap' }}>{euro(depreciationMonthly(d))}</td>
                            <td style={td}><RemoveButton name={d.name} onClick={() => removeCost('depreciations', i)} /></td>
                        </tr>
                    ))}
                </Table>
                <button className="btn btn-secondary btn-sm" style={{ marginTop: 6 }}
                    onClick={() => saveCosts({ depreciations: [...costs.depreciations, { name: 'Nuovo strumento', cost: 0, life: 60, use: 100 }] })}>+ Strumento</button>

                <label className="input-label" style={{ marginTop: 14 }}>Abbonamenti e utenze</label>
                <Table head={[['Nome'], ['€ al mese', 100], ['', 34]]}>
                    {costs.subscriptions.map((s, i) => (
                        <tr key={i} style={{ borderTop: '1px solid var(--border-light)' }}>
                            <td style={td}><Cell value={s.name} label="Nome dell'abbonamento" text onSave={name => saveCosts({ subscriptions: replace(costs.subscriptions, i, { name }) })} /></td>
                            <td style={td}><Cell value={s.cost} label={`Costo mensile di ${s.name}`} onSave={cost => saveCosts({ subscriptions: replace(costs.subscriptions, i, { cost }) })} /></td>
                            <td style={td}><RemoveButton name={s.name} onClick={() => removeCost('subscriptions', i)} /></td>
                        </tr>
                    ))}
                </Table>
                <button className="btn btn-secondary btn-sm" style={{ marginTop: 6 }}
                    onClick={() => saveCosts({ subscriptions: [...costs.subscriptions, { name: 'Nuovo abbonamento', cost: 0 }] })}>+ Abbonamento</button>

                {worked ? (
                    <Setting label="Ore di lavoro al mese" note={`Media dei fogli ore, ${worked.months === 1 ? '1 mese' : `${worked.months} mesi`} · spese ${euro(totals.monthly)} al mese`}>
                        <strong className="calc-costs-worked">{String(Math.round(worked.hours * 10) / 10).replace('.', ',')} h</strong>
                    </Setting>
                ) : (
                    <Setting label="Ore al mese, provvisorie" note={`Finché i fogli ore non hanno un mese finito · spese ${euro(totals.monthly)} al mese`}>
                        <Cell value={costs.monthlyHours} label="Ore al mese provvisorie" onSave={monthlyHours => monthlyHours > 0 && saveCosts({ monthlyHours })} />
                    </Setting>
                )}
            </details>

            <div className="detail-group">
                <label className="input-label">Quanto vuoi guadagnare</label>
                <Setting label="Minimo per ora di lavoro, €" note="Sotto questa cifra il calcolatore ti avvisa">
                    <Cell value={margin.target} label="Guadagno minimo per ora" onSave={target => save({ margin: { ...margin, target } })} />
                </Setting>
                <Setting label="Tasse e contributi, %" note="Tolti dal guadagno, non aggiunti al prezzo">
                    <Cell value={margin.tax} label="Percentuale di tasse e contributi" onSave={tax => save({ margin: { ...margin, tax: Math.min(tax, 100) } })} />
                </Setting>
            </div>
        </>
    );
}

function Table({ head, children }) {
    return (
        <div style={{ overflowX: 'auto' }}>
            <table className="calc-costs-table">
                <thead>
                    <tr style={{ color: 'var(--text-tertiary)', fontSize: '0.72rem' }}>
                        {head.map(([label, width, className], i) => <th key={i} className={className} style={{ ...th, width }}>{label}</th>)}
                    </tr>
                </thead>
                <tbody>{children}</tbody>
            </table>
        </div>
    );
}

function Setting({ label, note, children }) {
    return (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 10, fontSize: '0.88rem' }}>
            <span>{label}<br /><span style={hint}>{note}</span></span>
            <span style={{ width: 90, flex: 'none' }}>{children}</span>
        </div>
    );
}

function RemoveButton({ name, onClick }) {
    return <button type="button" className="btn btn-ghost btn-sm" title="Elimina" aria-label={`Elimina ${name}`} onClick={onClick}>✕</button>;
}

const parse = (raw) => {
    const n = parseFloat(String(raw).trim().replace(',', '.'));
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
};

// Valore libero mentre si scrive, salvato all'uscita dalla cella o con Invio
function Cell({ value, label, text, onSave }) {
    const [draft, setDraft] = useState(null);
    const commit = () => {
        if (draft === null) return;
        const next = text ? draft.trim().slice(0, 80) : draft.trim() === '' ? 0 : parse(draft);
        if (next !== null && next !== value) onSave(next);
        setDraft(null);
    };
    return (
        <input
            className="input"
            aria-label={label}
            inputMode={text ? undefined : 'decimal'}
            value={draft ?? (text ? value : String(value).replace('.', ','))}
            onChange={e => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
            style={{ padding: '5px 8px', textAlign: text ? 'left' : 'right', fontVariantNumeric: 'tabular-nums' }}
        />
    );
}

function AddWork({ onAdd }) {
    const [name, setName] = useState('');
    const [hours, setHours] = useState('');
    const [cost, setCost] = useState('');
    const [error, setError] = useState('');
    const submit = (e) => {
        e.preventDefault();
        const work = cleanWork({ id: newWorkId(), name, hours: parse(hours) || 0, cost: parse(cost) || 0, always: false });
        if (!work.name) { setError('Scrivi il nome della voce.'); return; }
        if (!work.hours && !work.cost) { setError('Metti le ore, la spesa o tutte e due.'); return; }
        onAdd(work);
        setName(''); setHours(''); setCost(''); setError('');
    };
    return (
        <form onSubmit={submit} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
            <input className="input" style={{ flex: '2 1 160px', padding: '5px 8px' }} aria-label="Nome della nuova voce" placeholder="Es. Marca da bollo" value={name} onChange={e => { setName(e.target.value); setError(''); }} />
            <input className="input" style={{ flex: '0 1 70px', padding: '5px 8px' }} aria-label="Ore della nuova voce" placeholder="Ore" inputMode="decimal" value={hours} onChange={e => { setHours(e.target.value); setError(''); }} />
            <input className="input" style={{ flex: '0 1 80px', padding: '5px 8px' }} aria-label="Spesa della nuova voce" placeholder="Spesa €" inputMode="decimal" value={cost} onChange={e => { setCost(e.target.value); setError(''); }} />
            <button className="btn btn-secondary btn-sm">+ Aggiungi</button>
            {error && <span style={{ ...hint, flexBasis: '100%', fontWeight: 600, color: 'var(--danger)' }}>{error}</span>}
        </form>
    );
}
