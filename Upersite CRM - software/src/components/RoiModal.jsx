import { useEffect, useMemo, useState } from 'react';
import { X, ExternalLink } from 'lucide-react';
import { parseAmount, projectNumbers, suggestedMyCosts } from '../utils/roi';
import ROI_CSS from './roiModalCss';

// Calcolatore ROI: quanto rende ogni lavoro a chi usa il CRM, dagli importi e dai fogli ore già nelle schede.

const eur = n => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, useGrouping: 'always' }).format(n || 0);
const num = (n, digits = 0) => (n || 0).toLocaleString('it-IT', { maximumFractionDigits: digits, useGrouping: 'always' });
const percent = n => (n === null ? '—' : `${n > 0 ? '+' : ''}${num(n)}%`);

function Field({ label, unit, value, onChange }) {
  return (
    <label className="roi-field">
      <span>{label}</span>
      <div className="roi-input">
        <input inputMode="decimal" value={value} onChange={e => onChange(e.target.value)} placeholder="0" />
        {unit && <em>{unit}</em>}
      </div>
    </label>
  );
}

function ExpensesInput({ customer, onUpdateCustomer }) {
  const [value, setValue] = useState(customer.roi?.expenses || '');
  const save = () => {
    if (String(value) !== String(customer.roi?.expenses || '')) {
      onUpdateCustomer(customer.id, { roi: { ...(customer.roi || {}), expenses: value } });
    }
  };
  return (
    <input className="roi-cell" inputMode="decimal" placeholder="0" value={value} aria-label={`Spese per ${customer.name}`}
      onChange={e => setValue(e.target.value)} onBlur={save} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
  );
}

function Projects({ customers, prefs, onChangePrefs, onUpdateCustomer, onOpenCustomer }) {
  const suggested = useMemo(() => suggestedMyCosts(customers), [customers]);
  const hourValue = prefs.hourValue ?? String(suggested.hourValue ?? 20);
  const tax = prefs.tax ?? String(suggested.tax ?? 0);

  // I prospect non sono ancora lavori: il loro preventivo potrebbe non andare in porto
  const rows = useMemo(() => customers
    .filter(c => c.status !== 'prospect')
    .map(c => ({ customer: c, ...projectNumbers(c, { hourValue: parseAmount(hourValue), tax: parseAmount(tax) }) }))
    .filter(r => r.value > 0)
    .sort((a, b) => (b.roi ?? -Infinity) - (a.roi ?? -Infinity) || b.value - a.value), [customers, hourValue, tax]);

  const counted = rows.filter(r => r.roi !== null);
  const invested = counted.reduce((s, r) => s + r.invested, 0);
  const net = counted.reduce((s, r) => s + r.net, 0);
  const hours = counted.reduce((s, r) => s + r.hours, 0);
  const expenses = counted.reduce((s, r) => s + r.expenses, 0);
  const missing = rows.length - counted.length;

  return (
    <div className="roi-projects">
      <div className="roi-grid roi-prefs">
        <Field label="Quanto vale una tua ora" unit="€" value={hourValue} onChange={v => onChangePrefs({ hourValue: v })} />
        <Field label="Tasse e contributi" unit="%" value={tax} onChange={v => onChangePrefs({ tax: v })} />
      </div>

      {rows.length === 0 ? (
        <div className="roi-empty">Nessun progetto con un importo: aggiungi un preventivo o delle rate a un cliente.</div>
      ) : (
        <>
          <div className="roi-scenarios">
            <div className="roi-scenario mid"><span>ROI complessivo</span><b className={net < 0 ? 'neg' : ''}>{percent(invested > 0 ? (net / invested) * 100 : null)}</b><small>su {counted.length} {counted.length === 1 ? 'progetto' : 'progetti'}</small></div>
            <div className="roi-scenario"><span>Guadagno oltre le tue ore</span><b className={net < 0 ? 'neg' : ''}>{eur(net)}</b><small>dopo tasse, ore e spese</small></div>
            <div className="roi-scenario"><span>Media all'ora</span><b>{hours > 0 ? eur((net + invested - expenses) / hours) : '—'}</b><small>su {num(hours, 1)} ore, dopo tasse e spese</small></div>
          </div>
          {missing > 0 && <p className="roi-note">{missing === 1 ? '1 progetto non ha ore' : `${missing} progetti non hanno ore`}: compila il foglio ore del cliente per vederne il ROI.</p>}

          <div className="roi-table-wrap">
            <table className="roi-table">
              <thead><tr><th>Cliente</th><th>Valore</th><th>Ore</th><th>Spese €</th><th>All'ora</th><th>Guadagno</th><th>ROI</th></tr></thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.id}>
                    <td data-label="Cliente"><button className="roi-link" onClick={() => onOpenCustomer(r.customer)} title="Apri la scheda">{r.name} <ExternalLink size={12} /></button></td>
                    <td data-label="Valore">{eur(r.value)}</td>
                    <td data-label="Ore" title={r.estimatedHours ? 'Ore stimate dal calcolatore preventivi' : ''}>{r.hours > 0 ? `${num(r.hours, 1)}${r.estimatedHours ? ' (stima)' : ''}` : '—'}</td>
                    <td data-label="Spese €"><ExpensesInput customer={r.customer} onUpdateCustomer={onUpdateCustomer} /></td>
                    <td data-label="All'ora">{r.perHour === null ? '—' : eur(r.perHour)}</td>
                    <td data-label="Guadagno">{r.roi === null ? '—' : eur(r.net)}</td>
                    <td data-label="ROI"><b className={r.roi === null ? '' : r.roi < 0 ? 'neg' : 'pos'}>{percent(r.roi)}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="roi-note">ROI = quanto ti resta, dopo le tasse, rispetto a quello che ci hai messo (ore × valore dell'ora + spese). A 0% hai guadagnato esattamente il valore delle tue ore.</p>
        </>
      )}
    </div>
  );
}

export default function RoiModal({ customers, prefs, onChangePrefs, onUpdateCustomer, onOpenCustomer, onClose }) {
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="roi-overlay" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="roi-card" role="dialog" aria-label="Calcolatore ROI">
        <div className="roi-head">
          <h2>Quanto rendono i tuoi lavori</h2>
          <button className="roi-close" onClick={onClose} title="Chiudi (Esc)" aria-label="Chiudi"><X size={18} /></button>
        </div>
        <div className="roi-body">
          <Projects customers={customers} prefs={prefs} onChangePrefs={onChangePrefs} onUpdateCustomer={onUpdateCustomer} onOpenCustomer={onOpenCustomer} />
        </div>
      </div>
      <style>{ROI_CSS}</style>
    </div>
  );
}
