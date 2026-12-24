import { useEffect, useRef, useState } from 'react';
import { FileText } from 'lucide-react';
import { viewMailFiles } from '../utils/mailClient';
import { MAIL_PACKAGES, customerQuote } from '../utils/mailTemplates';
import { calcConfigFrom, openHiddenCalculator, quoteTotal, saveQuoteFile } from '../utils/quickQuote';

// Preventivo in pochi clic: si sceglie il pacchetto, il PDF nasce dal calcolatore e finisce nella scheda del cliente.

const money = n => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n);
const amountOf = text => { const n = parseFloat(String(text).replace(',', '.')); return n > 0 ? n : 0; };

// onReady(cliente aggiornato) · label: cosa succede dopo · onCustomize(cliente): apre la scelta nel calcolatore vero
export default function QuickQuote({ customer, settings, label = 'Crea', onUpdateCustomer, onReady, onCancel, onCustomize }) {
    const saved = customer.calcConfig?.config;
    const own = customerQuote(customer);
    const calculator = useRef(null);
    const latest = useRef(customer);
    useEffect(() => { latest.current = customer; });
    const [prices, setPrices] = useState(null);
    const [choice, setChoice] = useState(() => (saved ? 'saved' : MAIL_PACKAGES[customer.packageType] ? customer.packageType : 'base'));
    const [discount, setDiscount] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    const inputFor = (id, off) => ({
        client: customer.name || '', contact: [customer.company, customer.phone && `Tel: ${customer.phone}`].filter(Boolean).join(' · '),
        ...(id === 'saved' ? { config: saved } : { package: id, discount: off }),
    });
    const firstInput = useRef(inputFor);

    // Il calcolatore si carica subito: intanto si vede già la scelta
    useEffect(() => {
        let alive = true;
        const hidden = openHiddenCalculator(settings);
        hidden.ready.then(api => {
            if (!alive) return;
            calculator.current = api;
            const ids = [...(saved ? ['saved'] : []), ...Object.keys(MAIL_PACKAGES)];
            setPrices(Object.fromEntries(ids.map(id => {
                try { return [id, quoteTotal(api.quickQuote(firstInput.current(id, 0)))]; } catch { return [id, 0]; }
            }).filter(([, total]) => total > 0)));
        }).catch(e => { if (alive) setError(e.message); });
        return () => { alive = false; calculator.current = null; hidden.close(); };
    }, [settings, saved]);

    const off = choice === 'saved' ? 0 : amountOf(discount);
    const total = prices?.[choice] ? prices[choice] - off : 0;

    const create = async () => {
        setBusy(true);
        setError('');
        try {
            const api = calculator.current;
            const payload = api.quickQuote(inputFor(choice, off));
            const file = await saveQuoteFile(api, 'pdf', customer.name);
            const packageType = payload.config.state.package;
            const updates = {
                files: [...(latest.current.files || []), file], quoteAmount: String(quoteTotal(payload)), ...(packageType ? { packageType } : {}),
                calcConfig: { ...calcConfigFrom(payload, file.id), ...(choice === 'saved' ? { configName: customer.calcConfig.configName || null } : {}) },
            };
            onUpdateCustomer(customer.id, updates);
            onReady({ ...latest.current, ...updates });
        } catch (e) { setError(e.message || String(e)); setBusy(false); }
    };
    const customize = () => {
        const payload = calculator.current.quickQuote(inputFor(choice, off));
        onCustomize({ ...customer, calcConfig: { config: payload.config, configName: null } });
    };

    return (
        <div className="qq">
            <b>Preventivo per {customer.name || 'questo cliente'}</b>
            {own && (
                <div className="qq-own">
                    <button type="button" className="qq-file" title={`Apri ${own.name}`} onClick={() => { const file = { name: own.name, path: own.storedPath }; viewMailFiles([file], file); }}>
                        <FileText size={16} aria-hidden="true" /><span>{own.name}</span>
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => onReady(customer)}>Usa questo</button>
                </div>
            )}
            <div className="qq-choices" role="group" aria-label={own ? 'Oppure creane uno nuovo' : 'Pacchetto'}>
                {own && <span className="qq-or">oppure nuovo:</span>}
                {[...(saved ? [['saved', 'Come nel calcolatore']] : []), ...Object.entries(MAIL_PACKAGES).map(([id, p]) => [id, p.label])].map(([id, name]) => (
                    <button key={id} type="button" className={`qq-choice${choice === id ? ' on' : ''}${id === 'saved' ? ' saved' : ''}`} aria-pressed={choice === id} disabled={busy} onClick={() => setChoice(id)}>
                        <b>{name}</b><span>{prices ? (prices[id] ? money(prices[id]) : '—') : '…'}</span>
                    </button>
                ))}
            </div>
            {choice !== 'saved' && <label className="qq-off">Sconto € <input className="cm-field" inputMode="decimal" value={discount} placeholder="0" disabled={busy} onChange={e => setDiscount(e.target.value)} /></label>}
            {prices && off > 0 && total <= 0 && <div className="cm-missing" role="status">Lo sconto supera il prezzo.</div>}
            {error && <div className="cm-error" role="alert">{error}</div>}
            <div className="cm-row">
                <button type="button" className="btn btn-primary" disabled={busy || !(total > 0)} onClick={create}>{busy ? 'Creo il PDF…' : `${label}${total > 0 ? ` · ${money(total)}` : ''}`}</button>
                {onCustomize && <button type="button" className="cm-link" disabled={busy || !prices} onClick={customize}>Personalizza nel calcolatore</button>}
                <button type="button" className="cm-link muted" disabled={busy} onClick={onCancel}>Annulla</button>
            </div>
        </div>
    );
}
