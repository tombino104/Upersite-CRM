import { useEffect, useMemo, useState } from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ResponsiveContainer } from 'recharts';
import { X, FileDown, Paperclip, TrendingUp, Briefcase, ExternalLink } from 'lucide-react';
import { generateId, uploadQuote } from '../utils/storage';
import {
  CLIENT_FIELDS, HORIZONS, SCENARIOS, clientRoi, clientRoiReady, parseAmount, projectNumbers, suggestedMyCosts,
} from '../utils/roi';
import ROI_CSS from './roiModalCss';

// Calcolatore ROI: "Per il cliente" stima quanto gli rende il sito (con PDF per la trattativa),
// "I miei progetti" dice quanto rende ogni lavoro, dagli importi e dai fogli ore già nel CRM.

const eur = n => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, useGrouping: 'always' }).format(n || 0);
const num = (n, digits = 0) => (n || 0).toLocaleString('it-IT', { maximumFractionDigits: digits, useGrouping: 'always' });
const percent = n => (n === null ? '—' : `${n > 0 ? '+' : ''}${num(n)}%`);

function Field({ label, hint, unit, value, onChange }) {
  return (
    <label className="roi-field">
      <span>{label}</span>
      <div className="roi-input">
        <input inputMode="decimal" value={value} onChange={e => onChange(e.target.value)} placeholder="0" />
        {unit && <em>{unit}</em>}
      </div>
      {hint && <small>{hint}</small>}
    </label>
  );
}

function ClientTab({ customers, studio, onUpdateCustomer }) {
  const [customerId, setCustomerId] = useState('');
  const [input, setInput] = useState(CLIENT_FIELDS);
  const [horizon, setHorizon] = useState(24);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const customer = customers.find(c => c.id === customerId) || null;
  const sorted = useMemo(() => [...customers].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'it')), [customers]);

  // Scegliendo un cliente si riparte dai suoi dati salvati, o dall'importo del suo preventivo
  const pick = id => {
    const next = customers.find(c => c.id === id);
    setCustomerId(id);
    setMessage(null);
    if (!next) return;
    if (next.roi?.client) {
      setInput({ ...CLIENT_FIELDS, ...next.roi.client });
      setHorizon(HORIZONS.includes(next.roi.horizon) ? next.roi.horizon : 24);
    } else {
      // I dati già scritti restano solo se non erano di un altro cliente
      setInput(prev => ({ ...(customerId ? CLIENT_FIELDS : prev), cost: String(next.quoteAmount || next.leadValue || '').replace('.', ',') }));
    }
  };
  const set = key => value => { setInput(prev => ({ ...prev, [key]: value })); setMessage(null); };

  const ready = clientRoiReady(input);
  const results = useMemo(() => SCENARIOS.map(s => ({ ...s, ...clientRoi(input, horizon, s.factor) })), [input, horizon]);
  const mid = results[1];

  const run = async attach => {
    setBusy(true);
    setMessage(null);
    try {
      const { makeRoiPdf } = await import('../utils/roiPdf');
      const blob = makeRoiPdf({ input, horizon, clientName: customer?.company || customer?.name || '', studio });
      const name = `ROI sito${customer ? ` - ${customer.name}` : ''}.pdf`.replace(/[\\/:*?"<>|]/g, ' ');
      if (attach) {
        const storedPath = await uploadQuote(blob, name, customer.name);
        const file = {
          id: generateId(), name, size: blob.size, type: 'application/pdf', storedPath,
          uploadedAt: new Date().toISOString(), isQuote: true, isRoi: true, quoteStatus: 'pending',
        };
        onUpdateCustomer(customer.id, {
          files: [...(customer.files || []), file],
          roi: { ...(customer.roi || {}), client: input, horizon },
        });
        setMessage({ ok: true, text: `PDF allegato a ${customer.name}: lo trovi tra i suoi preventivi.` });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      }
    } catch (err) {
      setMessage({ ok: false, text: `PDF non creato: ${err.message}` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="roi-client">
      <div className="roi-form">
        <label className="roi-field">
          <span>Cliente</span>
          <select className="roi-select" value={customerId} onChange={e => pick(e.target.value)}>
            <option value="">Nessuno (stima generica)</option>
            {sorted.map(c => <option key={c.id} value={c.id}>{c.name}{c.company ? ` · ${c.company}` : ''}</option>)}
          </select>
        </label>

        <h4>Quanto spende</h4>
        <div className="roi-grid">
          <Field label="Costo del sito" unit="€" value={input.cost} onChange={set('cost')} />
          <Field label="Costi mensili" unit="€" value={input.monthly} onChange={set('monthly')} />
        </div>

        <h4>Quanto gli porta il sito</h4>
        <div className="roi-grid">
          <Field label="Visite al mese" value={input.visits} onChange={set('visits')} />
          <Field label="Diventano contatti" unit="%" value={input.contactRate} onChange={set('contactRate')} />
          <Field label="Contatti che comprano" unit="%" value={input.closeRate} onChange={set('closeRate')} />
          <Field label="Mesi per ingranare" value={input.ramp} onChange={set('ramp')} />
        </div>

        <h4>Quanto vale un cliente per lui</h4>
        <div className="roi-grid">
          <Field label="Incasso per cliente" unit="€" value={input.sale} onChange={set('sale')} />
          <Field label="Quanto gli resta" unit="%" value={input.margin} onChange={set('margin')} />
        </div>
        <p className="roi-note">Visite e percentuali sono valori di partenza: cambiali con quelli veri del cliente. Se i suoi clienti tornano, nell'incasso conta tutte le volte.</p>
      </div>

      <div className="roi-results">
        <div className="roi-seg" role="group" aria-label="Periodo">
          {HORIZONS.map(h => <button key={h} className={h === horizon ? 'on' : ''} onClick={() => setHorizon(h)}>{h} mesi</button>)}
        </div>

        {!ready ? (
          <div className="roi-empty">Inserisci il costo del sito e l'incasso per cliente: il risultato compare qui.</div>
        ) : (
          <>
            <div className="roi-hero">
              <b>{mid.salesNeeded === 1 ? 'Serve 1 cliente nuovo' : `Servono ${num(mid.salesNeeded)} clienti nuovi`}</b>
              <span>in {horizon} mesi per ripagare tutto ({eur(mid.spent)}). La stima realistica ne prevede circa {num(mid.sales)}.</span>
            </div>

            {mid.net < 0 && (
              <div className="roi-message bad" role="status">
                Con questi numeri il sito non si ripaga in {horizon} mesi: meglio non mostrarli così. Controlla l'incasso medio: se un cliente torna, conta tutto quello che spende nel tempo.
              </div>
            )}

            <div className="roi-scenarios">
              {results.map(r => (
                <div key={r.id} className={`roi-scenario ${r.id}`}>
                  <span>{r.label}</span>
                  <b className={r.net < 0 ? 'neg' : ''}>{eur(r.net)}</b>
                  <small>{r.breakEven ? `Rientra al ${r.breakEven}° mese` : `Non rientra in ${horizon} mesi`}</small>
                  <small>ROI {percent(r.roi)}</small>
                </div>
              ))}
            </div>

            <div className="roi-chart">
              <h4>Saldo mese per mese, scenario realistico</h4>
              <ResponsiveContainer width="100%" height={210}>
                <AreaChart data={mid.series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-light)" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={18} />
                  <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={64} tickFormatter={eur} domain={[min => Math.min(0, min), max => Math.max(0, max)]} />
                  <Tooltip formatter={v => [eur(v), 'Saldo']} labelFormatter={m => (m === 0 ? 'Avvio' : `Mese ${m}`)} />
                  <ReferenceLine y={0} stroke="var(--text-tertiary)" />
                  <Area type="monotone" dataKey="balance" stroke="#1F6B4F" strokeWidth={2} fill="#1F6B4F" fillOpacity={0.12} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>

            <div className="roi-actions">
              <button className="btn btn-secondary" disabled={busy} onClick={() => run(false)}><FileDown size={16} /> Scarica PDF</button>
              <button className="btn btn-primary" disabled={busy || !customer} onClick={() => run(true)} title={customer ? '' : 'Scegli prima un cliente'}>
                <Paperclip size={16} /> Allega al cliente
              </button>
            </div>
          </>
        )}
        {message && <div className={`roi-message ${message.ok ? 'ok' : 'bad'}`} role="status">{message.text}</div>}
      </div>
    </div>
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

function ProjectsTab({ customers, prefs, onChangePrefs, onUpdateCustomer, onOpenCustomer }) {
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

export default function RoiModal({ customers, prefs, studio, onChangePrefs, onUpdateCustomer, onOpenCustomer, onClose }) {
  const [tab, setTab] = useState('client');
  const active = useMemo(() => customers.filter(c => !c.archivedAt), [customers]);

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="roi-overlay" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="roi-card" role="dialog" aria-label="Calcolatore ROI">
        <div className="roi-head">
          <h2>Calcolatore ROI</h2>
          <div className="roi-seg" role="tablist">
            <button role="tab" aria-selected={tab === 'client'} className={tab === 'client' ? 'on' : ''} onClick={() => setTab('client')}><TrendingUp size={15} /> Per il cliente</button>
            <button role="tab" aria-selected={tab === 'mine'} className={tab === 'mine' ? 'on' : ''} onClick={() => setTab('mine')}><Briefcase size={15} /> I miei progetti</button>
          </div>
          <button className="roi-close" onClick={onClose} title="Chiudi (Esc)" aria-label="Chiudi"><X size={18} /></button>
        </div>
        <div className="roi-body">
          {/* Nascosta e non smontata: passando all'altra scheda i dati inseriti restano */}
          <div hidden={tab !== 'client'}><ClientTab customers={active} studio={studio} onUpdateCustomer={onUpdateCustomer} /></div>
          {tab === 'mine' && <ProjectsTab customers={customers} prefs={prefs} onChangePrefs={onChangePrefs} onUpdateCustomer={onUpdateCustomer} onOpenCustomer={onOpenCustomer} />}
        </div>
      </div>
      <style>{ROI_CSS}</style>
    </div>
  );
}
