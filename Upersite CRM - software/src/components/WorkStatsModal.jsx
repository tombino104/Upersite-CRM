import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { parseAmount, suggestedMyCosts } from '../utils/roi';
import { formatDate, formatHours, monthLabel } from '../utils/timesheet';
import { workStats } from '../utils/workStats';
import { eur } from '../utils/statsFormat';
import LifetimeStats from './LifetimeStats';
import { Columns, Tile } from './StatsParts';
import ROI_CSS from './roiModalCss';

const whole = n => (n || 0).toLocaleString('it-IT', { maximumFractionDigits: n < 10 ? 1 : 0, useGrouping: 'always' });
const ROWS_SHOWN = 8;
const hourColumn = item => ({ ...item, value: item.hours, text: formatHours(item.hours), cap: item.hours > 0 ? whole(item.hours) : '' });

function ProjectBars({ stats, onOpenCustomer }) {
  const [measure, setMeasure] = useState('hours');
  const [all, setAll] = useState(false);
  const byRate = measure === 'rate';
  const rows = stats.projects.filter(p => (byRate ? p.rate !== null : p.tracked > 0));
  if (byRate) rows.sort((a, b) => b.rate - a.rate);
  const valueOf = p => (byRate ? p.rate : p.tracked);
  const max = Math.max(...rows.map(valueOf), 1);
  const shown = all ? rows : rows.slice(0, ROWS_SHOWN);
  return (
    <section className="ws-section">
      <div className="ws-title">
        <h3>{byRate ? 'Quanto rende un’ora, per progetto' : 'Ore per progetto'}</h3>
        <div className="roi-seg" role="group" aria-label="Cosa mostrare">
          <button type="button" className={byRate ? '' : 'on'} aria-pressed={!byRate} onClick={() => setMeasure('hours')}>Ore</button>
          <button type="button" className={byRate ? 'on' : ''} aria-pressed={byRate} onClick={() => setMeasure('rate')}>€ all’ora</button>
        </div>
      </div>
      {rows.length === 0 && <p className="roi-note">Serve l’importo del preventivo, in Pagamenti.</p>}
      <div className="ws-bars">
        {shown.map(p => (
          <button key={p.id} type="button" className="ws-bar" onClick={() => onOpenCustomer(p.customer)}
            title={`${p.name}: ${formatHours(p.tracked)}${p.rate !== null ? ` per ${eur(p.value)}, ${eur(p.rate)} all'ora` : ''}. Apri la scheda`}>
            <span className="ws-name">{p.name}{!p.done && <em> in corso</em>}</span>
            <span className="ws-track">
              <i style={{ width: `${(valueOf(p) / max) * 100}%` }} />
              {byRate && stats.average !== null && stats.average <= max && <u style={{ left: `${(stats.average / max) * 100}%` }} />}
            </span>
            <b>{byRate ? eur(p.rate) : formatHours(p.tracked)}</b>
          </button>
        ))}
      </div>
      {byRate && rows.length > 0 && stats.average !== null && <p className="roi-note ws-key"><u /> La tua media: {eur(stats.average)} all’ora</p>}
      {rows.length > ROWS_SHOWN && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAll(v => !v)}>{all ? 'Mostra meno' : `Mostra tutti (${rows.length})`}</button>}
    </section>
  );
}

function Planned({ rows }) {
  return (
    <section className="ws-section">
      <h3>Ore previste e ore vere</h3>
      <div className="ws-planned">
        {rows.map(p => {
          const drift = Math.round((p.tracked / p.planned - 1) * 100);
          return (
            <div key={p.id}>
              <span>{p.name}</span>
              <span>{formatHours(p.planned)} → <b>{formatHours(p.tracked)}</b></span>
              <b className={drift > 0 ? 'neg' : 'pos'}>{drift > 0 ? '+' : ''}{drift}%</b>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default function WorkStatsModal({ customers, prefs, ownId, onOpenCustomer, onClose }) {
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const stats = useMemo(() => {
    const suggested = suggestedMyCosts(customers);
    return workStats(customers, { hourValue: parseAmount(prefs.hourValue ?? suggested.hourValue ?? 0), tax: parseAmount(prefs.tax ?? suggested.tax ?? 0) });
  }, [customers, prefs]);

  const [view, setView] = useState(stats.total > 0 ? 'work' : 'all');
  const months = stats.months.map(m => hourColumn({ ...m, title: monthLabel(m.key), label: monthLabel(m.key, true).slice(0, 3) }));
  const netDiffers = stats.averageNet !== null && Math.abs(stats.averageNet - stats.average) >= 0.5;

  return (
    <div className="roi-overlay" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="roi-card" role="dialog" aria-label="Statistiche">
        <div className="roi-head">
          <h2>Statistiche</h2>
          <div className="roi-seg" role="group" aria-label="Quali statistiche">
            <button type="button" className={view === 'work' ? 'on' : ''} aria-pressed={view === 'work'} onClick={() => setView('work')}>Come lavoro</button>
            <button type="button" className={view === 'all' ? 'on' : ''} aria-pressed={view === 'all'} onClick={() => setView('all')}>Da sempre</button>
          </div>
          <button className="roi-close" onClick={onClose} title="Chiudi (Esc)" aria-label="Chiudi"><X size={18} /></button>
        </div>
        <div className="roi-body" key={view}>
          {view === 'all' ? <LifetimeStats customers={customers} ownId={ownId} onOpenCustomer={onOpenCustomer} /> : stats.total === 0 ? (
            <div className="roi-empty">Qui vedi come lavori: ore, progetti e quanto rende la tua ora.<br />Per iniziare segna le ore nella scheda di un cliente, con il pulsante <b>Ore lavorate</b>.</div>
          ) : (
            <>
              <div className="roi-scenarios ws-tiles">
                <Tile main label="La tua ora vale" value={stats.average === null ? '—' : eur(stats.average)}
                  note={stats.average === null ? 'mancano gli importi dei progetti' : `${netDiffers ? `${eur(stats.averageNet)} dopo tasse e spese, ` : ''}su ${stats.averageOn} ${stats.averageOn === 1 ? 'progetto' : 'progetti'} ${stats.averageDone ? (stats.averageOn === 1 ? 'finito' : 'finiti') : 'in corso'}`} />
                <Tile label="Ore lavorate" value={formatHours(stats.total)} note={`in ${stats.days} ${stats.days === 1 ? 'giorno' : 'giorni'}, ${formatHours(stats.total / stats.days)} al giorno`} />
                <Tile label="Progetti" value={stats.projects.length} note={`${stats.doneCount} ${stats.doneCount === 1 ? 'finito' : 'finiti'}, ${stats.openCount} in corso`} />
                <Tile label="Questo mese" value={stats.monthHours > 0 ? formatHours(stats.monthHours) : '0h'} note={stats.usualMonth === null ? 'primo mese segnato' : `di solito ${formatHours(stats.usualMonth)} al mese`} />
              </div>

              {stats.notes.length > 0 && <ul className="ws-notes">{stats.notes.map(note => <li key={note}>{note}</li>)}</ul>}

              <ProjectBars stats={stats} onOpenCustomer={onOpenCustomer} />

              <div className="ws-pair">
                <section className="ws-section">
                  <h3>Ore al mese</h3>
                  <Columns items={months} label="Ore al mese" />
                  {stats.bestWeek && <p className="roi-note">La settimana più piena: {formatHours(stats.bestWeek.hours)}, dal {formatDate(stats.bestWeek.start)}.</p>}
                </section>
                <section className="ws-section">
                  <h3>Ore per giorno della settimana</h3>
                  <Columns items={stats.weekdays.map(d => hourColumn({ ...d, title: d.key }))} label="Ore per giorno della settimana" />
                  <p className="roi-note">Lavori di più di {stats.topDay}.</p>
                </section>
              </div>

              {stats.planned.length > 0 && <Planned rows={stats.planned} />}

              {stats.missing.length > 0 && (
                <p className="roi-note">
                  {stats.missing.length === 1 ? 'Un progetto finito non ha ore, quindi non entra nella media: ' : `${stats.missing.length} progetti finiti non hanno ore, quindi non entrano nella media: `}
                  {stats.missing.slice(0, 6).map((p, i) => <span key={p.id}>{i > 0 && ', '}<button type="button" className="roi-link" onClick={() => onOpenCustomer(p.customer)}>{p.name}</button></span>)}
                  {stats.missing.length > 6 && ` e altri ${stats.missing.length - 6}`}.
                </p>
              )}
            </>
          )}
        </div>
      </div>
      <style>{ROI_CSS + WS_CSS}</style>
    </div>
  );
}

const WS_CSS = `
.ws-tiles { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.ws-notes { margin: 18px 0 0; padding: 0; list-style: none; display: grid; gap: 6px; font-size: .92rem; line-height: 1.45; }
.ws-section { margin-top: 24px; min-width: 0; }
.ws-section h3 { margin: 0; font-size: .95rem; }
.ws-title { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.ws-bars { display: grid; margin-top: 8px; }
.ws-bar { display: grid; grid-template-columns: minmax(110px, 220px) minmax(0, 1fr) 82px; align-items: center; gap: 12px; padding: 7px 8px; border: none; border-radius: 8px; background: none; color: inherit; font: inherit; font-size: .85rem; text-align: left; cursor: pointer; }
.ws-bar:hover, .ws-bar:focus-visible { background: var(--bg-input); }
.ws-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ws-name em { font-style: normal; font-size: .74rem; color: var(--text-secondary); }
.ws-track { position: relative; height: 16px; }
.ws-track i { display: block; height: 100%; min-width: 2px; border-radius: 0 4px 4px 0; background: var(--primary); }
.ws-track u { position: absolute; top: -7px; bottom: -7px; border-left: 1.5px dashed var(--text-secondary); }
.ws-bar > b { text-align: right; font-variant-numeric: tabular-nums; }
.ws-key { display: flex; align-items: center; gap: 8px; margin: 6px 8px 0; }
.ws-key u { height: 14px; border-left: 1.5px dashed var(--text-secondary); }
.ws-pair { display: grid; grid-template-columns: 1.4fr 1fr; gap: 32px; }
.ws-pair.even { grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 0 32px; }
.ws-pair.even .ws-bar { grid-template-columns: minmax(90px, 130px) minmax(0, 1fr) 32px; }
div.ws-bar { cursor: default; }
div.ws-bar:hover { background: none; }
.ws-years { width: 100%; margin-top: 8px; border-collapse: collapse; font-size: .88rem; font-variant-numeric: tabular-nums; }
.ws-years th, .ws-years td { padding: 8px; border-bottom: 1px solid var(--border-light); text-align: right; }
.ws-years th:first-child { text-align: left; }
.ws-years thead th { font-size: .76rem; font-weight: 600; color: var(--text-secondary); }
.ws-records { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 0 24px; margin: 8px 0 0; }
.ws-records > div { display: flex; flex-direction: column; gap: 2px; padding: 10px 8px; border-bottom: 1px solid var(--border-light); min-width: 0; }
.ws-records dt { font-size: .76rem; font-weight: 600; color: var(--text-secondary); }
.ws-records dd { display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 8px; margin: 0; }
.ws-records small { font-size: .8rem; color: var(--text-secondary); }
.ws-columns { display: flex; align-items: flex-end; height: 170px; margin: 12px 0 0; padding: 0; list-style: none; }
.ws-columns li { flex: 1; min-width: 0; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; }
.ws-columns i { width: 62%; max-width: 24px; flex: none; border-radius: 4px 4px 0 0; background: var(--primary); }
.ws-columns li:hover i { opacity: .8; }
.ws-cap { font-size: .74rem; font-variant-numeric: tabular-nums; padding-bottom: 3px; }
.ws-tick { width: 100%; padding-top: 5px; border-top: 1px solid var(--border); font-size: .72rem; color: var(--text-secondary); text-align: center; }
.ws-planned { margin-top: 8px; font-size: .85rem; }
.ws-planned > div { display: grid; grid-template-columns: minmax(0, 1fr) auto 56px; gap: 12px; padding: 8px; border-bottom: 1px solid var(--border-light); font-variant-numeric: tabular-nums; }
.ws-planned > div > :last-child { text-align: right; }
@media (max-width: 600px) {
  .ws-tiles { grid-template-columns: 1fr 1fr; }
  .ws-section { margin-top: 20px; }
  .ws-bar { grid-template-columns: minmax(0, 1fr) auto; gap: 4px 10px; padding: 7px 0; }
  .ws-bar > b { grid-column: 2; grid-row: 1; }
  .ws-track { grid-column: 1 / -1; height: 10px; }
  .ws-track u { top: -3px; bottom: -3px; }
  .ws-pair { grid-template-columns: minmax(0, 1fr); gap: 0; }
  .ws-pair.even { grid-template-columns: minmax(0, 1fr); }
  .ws-pair.even .ws-bar { grid-template-columns: minmax(0, 1fr) auto; }
  .ws-records { grid-template-columns: 1fr 1fr; gap: 0 12px; }
  .ws-records > div { padding: 8px 0; }
  .ws-years th, .ws-years td { padding: 8px 4px; }
  .ws-columns { height: 140px; }
}
`;
