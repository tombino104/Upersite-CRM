import { useMemo, useState } from 'react';
import { lifetimeStats } from '../utils/lifetimeStats';
import { formatDate, formatHours, monthLabel } from '../utils/timesheet';
import { Columns, Tile } from './StatsParts';
import { eur } from '../utils/statsFormat';

const ROWS_SHOWN = 6;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const short = n => (n >= 1000 ? `${(n / 1000).toLocaleString('it-IT', { maximumFractionDigits: n < 10000 ? 1 : 0 })}k` : Math.round(n).toLocaleString('it-IT'));

function Ranking({ title, rows, valueOf, textOf, note, onOpen }) {
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  const max = Math.max(...rows.map(valueOf), 1);
  const Row = onOpen ? 'button' : 'div';
  return (
    <section className="ws-section">
      <h3>{title}</h3>
      <div className="ws-bars">
        {(all ? rows : rows.slice(0, ROWS_SHOWN)).map(row => (
          <Row key={row.key ?? row.id} className="ws-bar" {...(onOpen ? { type: 'button', onClick: () => onOpen(row), title: `${row.name}. Apri la scheda` } : {})}>
            <span className="ws-name">{row.name}</span>
            <span className="ws-track"><i style={{ width: `${(valueOf(row) / max) * 100}%` }} /></span>
            <b>{textOf(row)}</b>
          </Row>
        ))}
      </div>
      {rows.length > ROWS_SHOWN && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAll(v => !v)}>{all ? 'Mostra meno' : `Mostra tutti (${rows.length})`}</button>}
      {note && <p className="roi-note">{note}</p>}
    </section>
  );
}

function Records({ records, onOpenCustomer }) {
  const { month, week, day, streak, biggest, longest, first } = records;
  const client = row => <button type="button" className="roi-link" onClick={() => onOpenCustomer(row.customer)}>{row.name}</button>;
  const rows = [
    month && ['Mese con più incassi', eur(month[1]), monthLabel(month[0])],
    biggest && ['Progetto più grande', eur(biggest.value), client(biggest)],
    longest && ['Progetto più lungo', formatHours(longest.hours), client(longest)],
    week && ['Settimana più piena', formatHours(week[1]), `dal ${formatDate(week[0])}`],
    day && ['Giornata più piena', formatHours(day[1]), formatDate(day[0])],
    streak?.length > 1 && ['Giorni di fila al lavoro', streak.length, `dal ${formatDate(streak.start)}`],
    first && ['Primo cliente', client(first), formatDate(first.since)],
  ].filter(Boolean);
  if (!rows.length) return null;
  return (
    <section className="ws-section">
      <h3>I tuoi record</h3>
      <dl className="ws-records">{rows.map(([label, value, detail]) => <div key={label}><dt>{label}</dt><dd><b>{value}</b><small>{detail}</small></dd></div>)}</dl>
    </section>
  );
}

export default function LifetimeStats({ customers, ownId, onOpenCustomer }) {
  const stats = useMemo(() => lifetimeStats(customers, { ownId }), [customers, ownId]);
  if (stats.empty) return <div className="roi-empty">Qui trovi i totali di sempre: incassi, clienti, ore e record.<br />Compaiono appena aggiungi un cliente.</div>;
  const season = stats.season.map(m => ({ ...m, title: m.key, text: eur(m.value), cap: m.value > 0 ? short(m.value) : '' }));
  const best = [...stats.season].sort((a, b) => b.value - a.value)[0];
  return (
    <>
      <div className="roi-scenarios ws-tiles">
        <Tile main label="Incassato" value={eur(stats.collected)} note={stats.since ? `dal ${formatDate(stats.since)}` : 'da sempre'} />
        <Tile label="Da incassare" value={eur(stats.pending)} note={stats.overdue > 0 ? `${eur(stats.overdue)} già scaduti` : 'niente di scaduto'} />
        <Tile label="Clienti" value={stats.clients} note={`${plural(stats.done, 'finito', 'finiti')}, ${stats.clients - stats.done} in corso`} />
        <Tile label="Progetto medio" value={stats.average === null ? '—' : eur(stats.average)} note={stats.average === null ? 'mancano gli importi' : `su ${plural(stats.pricedCount, 'progetto', 'progetti')}`} />
        <Tile label="Ore lavorate" value={stats.hours > 0 ? formatHours(stats.hours) : '0h'} note={`in ${plural(stats.days, 'giorno', 'giorni')}`} />
        <Tile label="Preventivi accettati" value={stats.decided ? `${Math.round((stats.accepted / stats.decided) * 100)}%` : '—'} note={stats.decided ? `${stats.accepted} su ${stats.decided} con risposta` : 'ancora nessuna risposta'} />
        <Tile label="Abbonamenti" value={eur(stats.recurring)} note="al mese, in media" />
        <Tile label="Cose fatte" value={stats.tasksDone + stats.ticketsClosed} note={`${stats.tasksDone} to-do, ${stats.ticketsClosed} ticket`} />
      </div>

      {stats.years.length > 0 && (
        <section className="ws-section">
          <h3>Anno per anno</h3>
          <table className="ws-years">
            <thead><tr><th scope="col">Anno</th><th scope="col">Incassato</th><th scope="col">Clienti nuovi</th><th scope="col">Ore</th></tr></thead>
            <tbody>{stats.years.map(y => <tr key={y.year}><th scope="row">{y.year}</th><td>{eur(y.collected)}</td><td>{y.clients}</td><td>{y.hours > 0 ? formatHours(y.hours) : '—'}</td></tr>)}</tbody>
          </table>
          {stats.undated > 0 && <p className="roi-note">{eur(stats.undated)} incassati non hanno una data: contano solo nel totale.</p>}
        </section>
      )}

      <Records records={stats.records} onOpenCustomer={onOpenCustomer} />

      <Ranking title="Chi ti ha pagato di più" rows={stats.paying} valueOf={c => c.paid} textOf={c => eur(c.paid)} onOpen={c => onOpenCustomer(c.customer)}
        note={stats.topShare === null ? '' : `I primi tre fanno il ${Math.round(stats.topShare * 100)}% dei tuoi incassi.`} />

      {best.value > 0 && (
        <section className="ws-section">
          <h3>In che mesi incassi</h3>
          <Columns items={season} label="Incassi per mese dell'anno" />
          <p className="roi-note">Tutti gli anni insieme, per scadenza della rata. Il mese migliore è {best.key}.</p>
        </section>
      )}

      <div className="ws-pair even">
        <Ranking title="Pacchetti venduti" rows={stats.packages} valueOf={p => p.count} textOf={p => p.count} />
        <Ranking title="Da dove arrivano" rows={stats.sources} valueOf={s => s.count} textOf={s => s.count} note={stats.sources.length ? `Diventati clienti: ${stats.sources.filter(s => s.won).map(s => `${s.name} ${s.won}`).join(', ') || 'nessuno per ora'}.` : ''} />
        <Ranking title="Perché li hai persi" rows={stats.reasons} valueOf={r => r.count} textOf={r => r.count} />
      </div>
    </>
  );
}
