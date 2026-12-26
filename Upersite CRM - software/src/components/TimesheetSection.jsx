import { lazy, Suspense, useMemo, useState } from 'react';
import { Download, FileText, Plus, X } from 'lucide-react';
import { generateId } from '../utils/storage';
import { formatDate, formatHours, hoursToInput, monthLabel, parseHours, toISO } from '../utils/timesheet';
import { viewFiles } from '../utils/fileViewer';
import { TimerPanel } from './WorkTimer';

// "Ore lavorate" di un cliente: si segna quanto si è lavorato e si vede quanto si guadagna all'ora.
// Ogni riga è { id, date, hours, description, createdAt }; le ore le usa anche il Calcolatore ROI (utils/roi.js).

const HoursChart = lazy(() => import('./HoursChart'));

const money = n => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: Number.isInteger(n) || n >= 100 ? 0 : 2 }).format(n);
const dayLabel = iso => new Date(`${iso}T12:00`).toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' });
const daysAgo = days => { const d = new Date(); d.setDate(d.getDate() - days); return toISO(d); };
const QUICK = [{ hours: 0.5, label: '30 min' }, { hours: 1, label: '1 ora' }, { hours: 2, label: '2 ore' }, { hours: 4, label: '4 ore' }];
const MONTHS_SHOWN = 3;

// projectValue = valore del progetto (preventivo o somma rate) · paidAmount = incassato finora
// estimatedHours = ore previste dal calcolatore preventivi, se il preventivo è collegato
export default function TimesheetSection({ customerName, entries: rawEntries, onChange, projectValue, paidAmount, estimatedHours, timer, onClose }) {
    const entries = useMemo(() => rawEntries || [], [rawEntries]);
    const [editing, setEditing] = useState(null); // { id, date, hours, description } mentre si corregge una riga
    const [showAll, setShowAll] = useState(false);

    const total = entries.reduce((sum, e) => sum + e.hours, 0);
    const perHour = total > 0 && projectValue > 0 ? projectValue / total : 0;
    const months = useMemo(() => {
        const map = new Map();
        for (const e of [...entries].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''))) {
            const key = e.date.slice(0, 7);
            if (!map.has(key)) map.set(key, []);
            map.get(key).push(e);
        }
        return [...map];
    }, [entries]);

    const add = ({ date, hours, description }) => onChange([...entries, { id: generateId(), date, hours, description, createdAt: new Date().toISOString() }]);
    const saveRow = () => {
        const hours = parseHours(editing.hours);
        if (!editing.date || !hours) return;
        onChange(entries.map(e => (e.id === editing.id ? { ...e, date: editing.date, hours, description: editing.description.trim() } : e)));
        setEditing(null);
    };

    return (
        <div className="modal-overlay" style={{ zIndex: 1100 }} onClick={e => e.target === e.currentTarget && onClose()}>
            <div className="modal-content ts" role="dialog" aria-label="Ore lavorate">
                <style>{CSS}</style>
                <header>
                    <h2>Ore lavorate <span>{customerName}</span></h2>
                    <button type="button" className="btn btn-ghost btn-icon" aria-label="Chiudi" title="Chiudi" onClick={onClose}><X size={18} /></button>
                </header>
                <div className="ts-body">
                    {timer && <TimerPanel {...timer} />}
                    <AddHours onAdd={add} />

                    {total > 0 ? (
                        <section className="ts-result">
                            <p>
                                Hai lavorato <b>{formatHours(total)}</b>
                                {perHour ? <> per un progetto da <b>{money(projectValue)}</b>: finora guadagni <strong>{money(perHour)} all&apos;ora</strong>.</> : '.'}
                            </p>
                            {!perHour && <small>Scrivi l&apos;importo del preventivo in Pagamenti e qui vedi quanto guadagni all&apos;ora.</small>}
                            {perHour > 0 && paidAmount > 0 && paidAmount < projectValue && <small>Con i {money(paidAmount)} già incassati sei a {money(paidAmount / total)} all&apos;ora.</small>}
                            {estimatedHours > 0 && <Budget used={total} planned={estimatedHours} value={projectValue} />}
                        </section>
                    ) : (
                        <p className="ts-empty">
                            Ogni volta che lavori per questo cliente, segna qui quanto. Il CRM divide il valore del progetto per le ore e ti dice quanto guadagni davvero all&apos;ora.
                            {estimatedHours > 0 && ` Nel preventivo hai previsto ${formatHours(estimatedHours)}.`}
                        </p>
                    )}

                    {(showAll ? months : months.slice(0, MONTHS_SHOWN)).map(([key, rows]) => (
                        <section key={key} className="ts-month">
                            <h3>{monthLabel(key)} <span>{formatHours(rows.reduce((sum, e) => sum + e.hours, 0))}</span></h3>
                            {rows.map(e => (editing?.id === e.id ? (
                                <form key={e.id} className="ts-edit" onSubmit={ev => { ev.preventDefault(); saveRow(); }}>
                                    <input className="input" type="date" aria-label="Giorno" value={editing.date} onChange={ev => setEditing({ ...editing, date: ev.target.value })} />
                                    <input className="input" aria-label="Ore" value={editing.hours} onChange={ev => setEditing({ ...editing, hours: ev.target.value })} />
                                    <input className="input wide" aria-label="Cosa hai fatto" placeholder="Cosa hai fatto" value={editing.description} onChange={ev => setEditing({ ...editing, description: ev.target.value })} />
                                    <button type="submit" className="btn btn-primary btn-sm" disabled={!editing.date || !parseHours(editing.hours)}>Salva</button>
                                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}>Annulla</button>
                                    <button type="button" className="ts-delete" onClick={() => { onChange(entries.filter(x => x.id !== e.id)); setEditing(null); }}>Elimina</button>
                                </form>
                            ) : (
                                <button key={e.id} type="button" className="ts-row" title="Tocca per correggere" onClick={() => setEditing({ id: e.id, date: e.date, hours: hoursToInput(e.hours), description: e.description || '' })}>
                                    <time>{dayLabel(e.date)}</time><span className={e.description ? '' : 'none'}>{e.description || 'Senza descrizione'}</span><b>{formatHours(e.hours)}</b>
                                </button>
                            )))}
                        </section>
                    ))}
                    {!showAll && months.length > MONTHS_SHOWN && <button type="button" className="ts-link" onClick={() => setShowAll(true)}>Mostra i mesi precedenti ({months.length - MONTHS_SHOWN})</button>}

                    {entries.length > 0 && <Report entries={entries} customerName={customerName} />}
                </div>
            </div>
        </div>
    );
}

// ── Segnare le ore ──

function AddHours({ onAdd }) {
    const [hours, setHours] = useState('');
    const [date, setDate] = useState(() => daysAgo(0));
    const [description, setDescription] = useState('');
    const value = parseHours(hours);
    const today = daysAgo(0);
    const yesterday = daysAgo(1);
    const [otherDay, setOtherDay] = useState(false);
    const submit = e => {
        e.preventDefault();
        if (!value || !date) return;
        onAdd({ date, hours: value, description: description.trim() });
        setHours('');
        setDescription('');
    };
    const day = (label, iso) => <button type="button" className={!otherDay && date === iso ? 'on' : ''} aria-pressed={!otherDay && date === iso} onClick={() => { setOtherDay(false); setDate(iso); }}>{label}</button>;
    return (
        <form className="ts-add" onSubmit={submit}>
            <b>Oppure scrivi quanto hai lavorato</b>
            <div className="ts-chips">
                {QUICK.map(q => <button key={q.hours} type="button" className={value === q.hours ? 'on' : ''} aria-pressed={value === q.hours} onClick={() => setHours(hoursToInput(q.hours))}>{q.label}</button>)}
                <input className="input" value={hours} aria-label="Ore lavorate" placeholder="oppure 1:45" onChange={e => setHours(e.target.value)} />
            </div>
            <div className="ts-chips">
                {day('Oggi', today)}{day('Ieri', yesterday)}
                {otherDay ? <input className="input" type="date" aria-label="Giorno" value={date} max={today} onChange={e => setDate(e.target.value)} />
                    : <button type="button" onClick={() => setOtherDay(true)}>Altro giorno</button>}
            </div>
            <div className="ts-last">
                <input className="input" value={description} aria-label="Cosa hai fatto" placeholder="Cosa hai fatto? (se vuoi)" onChange={e => setDescription(e.target.value)} />
                <button type="submit" className="btn btn-primary" disabled={!value || !date}><Plus size={16} /> {value ? `Aggiungi ${formatHours(value)}` : 'Aggiungi'}</button>
            </div>
        </form>
    );
}

// ── Ore previste nel preventivo ──

function Budget({ used, planned, value }) {
    const left = planned - used;
    const tone = left < 0 ? 'over' : used / planned >= 0.8 ? 'near' : '';
    return (
        <div className={`ts-budget ${tone}`}>
            <div className="ts-bar"><i style={{ width: `${Math.min(100, (used / planned) * 100)}%` }} /></div>
            <small>
                Nel preventivo avevi previsto {formatHours(planned)}: <b>{left < 0 ? `${formatHours(-left)} in più del previsto` : left === 0 ? 'le hai usate tutte' : `te ne restano ${formatHours(left)}`}</b>.
                {value > 0 && ` Con le ore previste erano ${money(value / planned)} all'ora.`}
            </small>
        </div>
    );
}

// ── Grafico ed esportazione ──

function Report({ entries, customerName }) {
    const [open, setOpen] = useState(false);
    const [period, setPeriod] = useState('all');
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [busy, setBusy] = useState(false);
    const now = new Date();
    const month = offset => [toISO(new Date(now.getFullYear(), now.getMonth() + offset, 1)), toISO(new Date(now.getFullYear(), now.getMonth() + offset + 1, 0))];
    const [start, end] = { all: ['', ''], month: month(0), last: month(-1), custom: [from, to] }[period];
    const list = entries.filter(e => (!start || e.date >= start) && (!end || e.date <= end)).sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || '').localeCompare(b.createdAt || ''));
    const title = !start && !end ? 'Tutto il periodo' : `${start ? `Dal ${formatDate(start)}` : 'Dall\'inizio'} ${end ? `al ${formatDate(end)}` : 'a oggi'}`;
    const fileName = `Ore_${(customerName || 'cliente').replace(/[^\w-]+/g, '_')}`;

    const csv = () => {
        const quote = s => `"${String(s).replace(/"/g, '""')}"`;
        const rows = [['Data', 'Ore', 'Descrizione'], ...list.map(e => [formatDate(e.date), hoursToInput(e.hours), e.description || '']), ['TOTALE', hoursToInput(list.reduce((sum, e) => sum + e.hours, 0)), '']];
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([`\ufeff${rows.map(r => r.map(quote).join(';')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' }));
        link.download = `${fileName}.csv`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    };
    const pdf = async () => {
        setBusy(true);
        try {
            const { timesheetPdf } = await import('../utils/timesheetPdf');
            viewFiles([{ name: `${fileName}.pdf`, type: 'application/pdf', data: timesheetPdf({ customerName, title, entries: list }) }]);
        } finally { setBusy(false); }
    };
    return (
        <details className="ts-report" onToggle={e => setOpen(e.currentTarget.open)}>
            <summary>Grafico, PDF ed Excel</summary>
            {open && (
                <>
                    <div className="ts-chips">
                        <select className="input" aria-label="Periodo" value={period} onChange={e => setPeriod(e.target.value)}>
                            <option value="all">Tutto il periodo</option><option value="month">Questo mese</option><option value="last">Mese scorso</option><option value="custom">Scelgo le date</option>
                        </select>
                        {period === 'custom' && <><input className="input" type="date" aria-label="Dal" value={from} onChange={e => setFrom(e.target.value)} /><input className="input" type="date" aria-label="Al" value={to} onChange={e => setTo(e.target.value)} /></>}
                        <button type="button" disabled={!list.length || busy} onClick={pdf}><FileText size={15} /> {busy ? 'Preparo…' : 'PDF'}</button>
                        <button type="button" disabled={!list.length} onClick={csv}><Download size={15} /> Excel (CSV)</button>
                    </div>
                    {list.length ? <Suspense fallback={<div className="ts-chart" />}><HoursChart entries={list} /></Suspense> : <p className="ts-empty">Nessuna ora in questo periodo.</p>}
                </>
            )}
        </details>
    );
}

const CSS = `
.ts { max-width: 640px; max-height: 92vh; display: flex; flex-direction: column; overflow: hidden; }
.ts header { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 16px 16px 10px 22px; }
.ts h2 { margin: 0; min-width: 0; font-size: 1.12rem; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ts h2 span { font-weight: 500; color: var(--text-secondary); }
.ts-body { flex: 1; min-height: 0; overflow-y: auto; padding: 4px 22px 24px; }
.ts-add { padding: 15px; border-radius: 14px; background: var(--bg-input); }
.ts-add > b { font-size: .95rem; }
.ts-timer { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 14px; margin-bottom: 12px; }
.ts-timer .btn { display: inline-flex; align-items: center; gap: 8px; height: 40px; padding: 0 16px; white-space: nowrap; }
.ts-timer small { flex: 1 1 200px; font-size: .82rem; line-height: 1.45; color: var(--text-secondary); }
.ts-timer.on { display: block; padding: 15px; border-radius: 14px; background: var(--primary-ghost); }
.ts-timer-head { display: flex; align-items: baseline; gap: 10px; }
.ts-timer-head strong { font-size: 1.7rem; line-height: 1.1; font-variant-numeric: tabular-nums; }
.ts-timer-head span { font-size: .84rem; color: var(--text-secondary); }
.ts-chips { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; margin-top: 10px; }
.ts-chips button { display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 13px; border: 1px solid var(--border); border-radius: 10px; background: var(--bg-card); color: inherit; font: inherit; font-size: .85rem; font-weight: 600; cursor: pointer; }
.ts-chips button.on { border-color: var(--primary); background: var(--primary); color: #fff; }
.ts-chips button:disabled { opacity: .5; cursor: default; }
.ts .input { width: auto; height: 36px; box-sizing: border-box; padding: 0 11px; border-radius: 10px; font-size: .88rem; background: var(--bg-card); }
.ts-report .input, .ts-edit .input { background: var(--bg-input); }
.ts-chips .input:not([type=date]):not(select) { width: 118px; }
.ts-last { display: flex; gap: 8px; margin-top: 10px; }
.ts-last .input { flex: 1; min-width: 0; height: 40px; }
.ts-last .btn { display: inline-flex; align-items: center; gap: 6px; height: 40px; padding: 0 16px; white-space: nowrap; }
.ts-result { margin: 18px 0 6px; }
.ts-result p { margin: 0; font-size: 1.05rem; line-height: 1.55; }
.ts-result strong { color: var(--primary); }
.ts-result small { display: block; margin-top: 4px; font-size: .84rem; line-height: 1.5; color: var(--text-secondary); }
.ts-empty { margin: 18px 0 0; font-size: .9rem; line-height: 1.55; color: var(--text-secondary); }
.ts-budget { margin-top: 12px; }
.ts-budget b { color: var(--text-primary); }
.ts-bar { height: 8px; border-radius: 4px; background: var(--border-light); overflow: hidden; }
.ts-bar i { display: block; height: 100%; border-radius: 4px; background: var(--primary); }
.ts-budget.near .ts-bar i { background: var(--warning); }
.ts-budget.over .ts-bar i { background: var(--danger); }
.ts-budget.over b { color: var(--danger); }
.ts-month { margin-top: 20px; }
.ts-month h3 { display: flex; justify-content: space-between; margin: 0 0 4px; padding: 0 8px; font-size: .84rem; font-weight: 600; color: var(--text-secondary); }
.ts-row { width: 100%; display: grid; grid-template-columns: 92px minmax(0, 1fr) auto; gap: 12px; align-items: baseline; padding: 10px 8px; border: none; border-top: 1px solid var(--border-light); background: none; color: inherit; font: inherit; font-size: .89rem; text-align: left; cursor: pointer; }
.ts-row:hover { background: var(--bg-hover); }
.ts-row time { color: var(--text-secondary); }
.ts-row span { overflow-wrap: anywhere; }
.ts-row .none { color: var(--text-tertiary); }
.ts-row b, .ts-month h3 span { font-variant-numeric: tabular-nums; white-space: nowrap; }
.ts-edit { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; padding: 10px 8px; border-top: 1px solid var(--border-light); }
.ts-edit .input:nth-child(2) { width: 74px; }
.ts-edit .wide { flex: 1 1 200px; min-width: 0; }
.ts-delete { margin-left: auto; padding: 0; border: none; background: none; color: var(--danger); font: inherit; font-size: .82rem; font-weight: 600; cursor: pointer; }
.ts-link { margin: 14px 8px 0; padding: 0; border: none; background: none; color: var(--primary); font: inherit; font-size: .85rem; font-weight: 600; cursor: pointer; }
.ts-report { margin-top: 24px; padding-top: 14px; border-top: 1px solid var(--border); }
.ts-report summary { font-size: .87rem; font-weight: 600; color: var(--text-secondary); cursor: pointer; }
.ts-chart { height: 200px; margin-top: 14px; }
@media (max-width: 600px) {
  .ts header { padding: calc(10px + env(safe-area-inset-top)) 10px 8px 16px; }
  .ts-body { padding: 2px 14px calc(20px + env(safe-area-inset-bottom)); }
  .ts-add { padding: 12px; }
  .ts .input { font-size: 16px; }
  .ts-chips button { padding: 0 11px; }
  .ts-last { flex-wrap: wrap; }
  .ts-last .input { flex-basis: 100%; }
  .ts-last .btn { flex: 1; justify-content: center; }
  .ts-row { grid-template-columns: 78px minmax(0, 1fr) auto; gap: 8px; }
}
`;
