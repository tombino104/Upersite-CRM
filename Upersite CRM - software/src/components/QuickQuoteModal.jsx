import { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, FileText, Mail, Pencil, Search, UserPlus, X } from 'lucide-react';
import { CUSTOMER_EXTERNAL_UPDATE } from './CalculatorModal';
import FRAME_CSS from './roiModalCss';
import MAIL_CSS from './mailCss';
import { addCalcQuote } from '../utils/calcQuotes';
import { isOverlayOpen } from '../utils/fileViewer';
import { newProspect } from '../utils/leads';
import { viewMailFiles } from '../utils/mailClient';
import { MAIL_PACKAGES } from '../utils/mailTemplates';
import { calcConfigFrom, openHiddenCalculator, quoteClient, quoteTotal, saveQuoteFile } from '../utils/quickQuote';
import { parseAmount } from '../utils/roi';
import { generateId } from '../utils/storage';
import { formatHours } from '../utils/timesheet';

const RESULTS = 6;
const cents = n => Math.round(n * 100) / 100;
const money = n => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n);
const typed = n => String(n).replace('.', ',');
const plain = text => String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

function PickCustomer({ customers, onPick }) {
    const [query, setQuery] = useState('');
    const wanted = plain(query);
    const found = useMemo(() => customers
        .filter(c => !wanted || [c.name, c.company].some(text => plain(text).includes(wanted)))
        .sort((a, b) => plain(a.name).localeCompare(plain(b.name), 'it')), [customers, wanted]);
    const isNew = wanted && !customers.some(c => plain(c.name) === wanted);
    return (
        <>
            <div className="qm-search">
                <Search size={16} aria-hidden="true" />
                <input id="qm-customer" className="cm-field" autoFocus autoComplete="off" value={query} placeholder="Cerca, o scrivi un nome nuovo" onChange={e => setQuery(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && wanted) onPick(found[0] || { name: query.trim() }); }} />
            </div>
            {wanted && (
                <div className="qm-found">
                    {found.slice(0, RESULTS).map(c => <button key={c.id} type="button" onClick={() => onPick(c)}><b>{c.name || 'Senza nome'}</b>{c.company && c.company !== c.name && <span>{c.company}</span>}</button>)}
                    {isNew && <button type="button" onClick={() => onPick({ name: query.trim() })}><UserPlus size={15} aria-hidden="true" /><b>Nuovo cliente «{query.trim()}»</b></button>}
                </div>
            )}
        </>
    );
}

export default function QuickQuoteModal({ customers, initialCustomer = null, settings, hasOpenWork, startsHere, onStartsHere, onAddCustomer, onUpdateCustomer, onCustomize, onEditDocument, onResume, onSendQuote, onOpenCustomer, onClose }) {
    const frame = useRef(null);
    const [picked, setPicked] = useState(initialCustomer);
    const [api, setApi] = useState(null);
    const [prices, setPrices] = useState(null);
    const [choice, setChoice] = useState(() => (MAIL_PACKAGES[initialCustomer?.packageType] ? initialCustomer.packageType : 'base'));
    const [price, setPrice] = useState(null);
    const [showDiscount, setShowDiscount] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [done, setDone] = useState(null);
    const [work] = useState(() => !!hasOpenWork());
    const [atStart] = useState(settings);

    useEffect(() => {
        const onKey = e => {
            if (e.key !== 'Escape' || isOverlayOpen(frame.current)) return;
            e.stopPropagation();
            if (!busy) onClose();
        };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    }, [onClose, busy]);

    useEffect(() => {
        let alive = true;
        const hidden = openHiddenCalculator(atStart);
        hidden.ready.then(page => {
            if (!alive) return;
            setPrices(Object.fromEntries(Object.keys(MAIL_PACKAGES).map(id => {
                try { return [id, quoteTotal(page.quickQuote({ package: id }))]; } catch { return [id, 0]; }
            })));
            setApi(page);
        }).catch(e => { if (alive) setError(e.message); });
        return () => { alive = false; hidden.close(); };
    }, [atStart]);

    const list = prices?.[choice] || 0;
    const total = price === null ? list : cents(parseAmount(price));
    const lower = total > 0 && total < list;
    const input = useMemo(() => ({
        ...quoteClient(picked || {}), package: choice,
        ...(total > 0 && total !== list ? { price: total, discount: lower && showDiscount ? cents(list - total) : 0 } : {}),
    }), [picked, choice, total, list, lower, showDiscount]);
    const margin = useMemo(() => {
        if (!api || !(total > 0)) return null;
        try { return api.quickQuote(input).margin; } catch { return null; }
    }, [api, input, total]);

    const pickPackage = id => { setChoice(id); setPrice(null); };
    const pick = customer => {
        setPicked(customer);
        if (MAIL_PACKAGES[customer.packageType] && price === null) setChoice(customer.packageType);
    };

    const create = async () => {
        setBusy(true);
        setError('');
        try {
            const payload = api.quickQuote(input);
            const file = await saveQuoteFile(api, 'pdf', picked.name);
            const customer = picked.id ? customers.find(c => c.id === picked.id) || picked : newProspect(generateId, { name: picked.name });
            const accepted = (customer.files || []).some(f => f.isQuote && f.quoteStatus === 'accepted');
            const updates = { files: [...(customer.files || []), file], ...addCalcQuote(customer, calcConfigFrom(payload, file.id), !accepted) };
            if (picked.id) {
                onUpdateCustomer(customer.id, updates);
                window.dispatchEvent(new CustomEvent(CUSTOMER_EXTERNAL_UPDATE, { detail: { id: customer.id, updates } }));
            } else onAddCustomer({ ...customer, ...updates });
            setDone({ customer: { ...customer, ...updates }, file, total: quoteTotal(payload), isNew: !picked.id, second: accepted });
        } catch (e) { setError(e.message || String(e)); }
        setBusy(false);
    };
    const customize = (three = false) => {
        const config = api && list > 0 ? api.quickQuote(input).config : null;
        onCustomize({ ...(picked || {}), name: picked?.name || '', calcConfig: config ? { config, configName: null } : null }, three);
    };
    const openFile = () => { const file = { name: done.file.name, path: done.file.storedPath }; viewMailFiles([file], file); };

    return (
        <div className="roi-overlay" ref={frame} onClick={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
            <div className="roi-card qm" role="dialog" aria-label="Preventivo veloce">
                <div className="roi-head">
                    <h2>{done ? 'Preventivo pronto' : 'Preventivo veloce'}</h2>
                    <button type="button" className="roi-close" disabled={busy} onClick={onClose} title="Chiudi (Esc)" aria-label="Chiudi"><X size={18} /></button>
                </div>
                {done ? (
                    <div className="roi-body">
                        <p className="qm-done"><b>{money(done.total)}</b> per {done.customer.name}. {done.isNew ? 'Ho creato la scheda e ci ho messo il PDF.' : 'Il PDF è nella sua scheda.'}{done.second && ' Resta principale il preventivo già accettato.'}</p>
                        <div className="qm-after">
                            <button type="button" className="btn btn-primary" onClick={openFile}><FileText size={16} /> Apri il PDF</button>
                            <button type="button" className="btn btn-secondary doc-edit" onClick={() => onEditDocument(done.customer, done.file.id)}><Pencil size={16} /> Modifica documento</button>
                            <button type="button" className="btn btn-secondary" onClick={() => onSendQuote(done.customer)}><Mail size={16} /> Scrivi l&apos;email</button>
                            <button type="button" className="btn btn-secondary" onClick={() => onOpenCustomer(done.customer)}><ExternalLink size={16} /> Apri la scheda</button>
                        </div>
                    </div>
                ) : (
                    <div className="roi-body">
                        {work && <p className="qm-work">Nel calcolatore c&apos;è un preventivo non salvato. <button type="button" className="cm-link" onClick={onResume}>Riprendilo</button></p>}
                        <div className="qq-choices qm-kind" role="group" aria-label="Quanti prezzi proponi">
                            <button type="button" className="qq-choice on" aria-pressed="true"><b>Un prezzo</b><span>lo fai da qui</span></button>
                            <button type="button" className="qq-choice" aria-pressed="false" disabled={busy} onClick={() => customize(true)}><b>Tre prezzi</b><span>il cliente sceglie</span></button>
                        </div>
                        <label className="cm-label" htmlFor="qm-customer">Cliente</label>
                        {picked ? (
                            <div className="qm-picked"><b>{picked.name || 'Senza nome'}</b>{!picked.id && <span>nuovo</span>}{!initialCustomer && <button type="button" className="cm-link" disabled={busy} onClick={() => setPicked(null)}>Cambia</button>}</div>
                        ) : <PickCustomer customers={customers} onPick={pick} />}

                        <span className="cm-label">Pacchetto</span>
                        <div className="qq-choices qm-packages" role="group" aria-label="Pacchetto">
                            {Object.entries(MAIL_PACKAGES).map(([id, p]) => (
                                <button key={id} type="button" className={`qq-choice${choice === id ? ' on' : ''}`} aria-pressed={choice === id} disabled={busy} onClick={() => pickPackage(id)}>
                                    <b>{p.label}</b><span>{prices ? (prices[id] ? money(prices[id]) : '—') : '…'}</span>
                                </button>
                            ))}
                        </div>

                        <label className="cm-label" htmlFor="qm-price">Prezzo</label>
                        <div className="qm-price">
                            <span aria-hidden="true">€</span>
                            <input id="qm-price" className="cm-field" inputMode="decimal" autoComplete="off" value={price ?? (list ? typed(list) : '')} disabled={busy || !prices} onChange={e => setPrice(e.target.value)} onFocus={e => e.target.select()} />
                            {price !== null && total !== list && <button type="button" className="cm-link" disabled={busy} onClick={() => setPrice(null)}>Torna a {money(list)}</button>}
                        </div>
                        {margin?.rate != null && <p className={`qm-rate${margin.rate < margin.target ? ' low' : ''}`}>Per te: {formatHours(margin.hours)}, ti restano {money(cents(margin.rate))} all&apos;ora{margin.rate < margin.target ? `, sotto il tuo minimo di ${money(margin.target)}` : ''}</p>}
                        {lower && <label className="cm-check"><input type="checkbox" checked={showDiscount} disabled={busy} onChange={e => setShowDiscount(e.target.checked)} /> Scrivi nel preventivo lo sconto di {money(cents(list - total))}</label>}

                        {error && <div className="cm-error" role="alert">{error}</div>}
                        <div className="qm-go">
                            <button type="button" className="btn btn-primary" disabled={busy || !picked || !api || !(total > 0)} onClick={create}>{busy ? 'Creo il PDF…' : `Crea${total > 0 ? ` · ${money(total)}` : ''}`}</button>
                            <button type="button" className="btn btn-secondary" disabled={busy} title="Funzioni, ore e tutto il resto" onClick={() => customize()}>Personalizza</button>
                        </div>
                        <label className="cm-check qm-start"><input type="checkbox" checked={startsHere} onChange={e => onStartsHere(e.target.checked)} /> Parti sempre da qui, non dal calcolatore completo</label>
                    </div>
                )}
            </div>
            <style>{FRAME_CSS + MAIL_CSS + QM_CSS}</style>
        </div>
    );
}

const QM_CSS = `
.roi-card.qm { max-width: 480px; }
.qm .roi-body { padding-top: 14px; }
.qm .btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; }
.qm .btn:disabled { opacity: .45; cursor: not-allowed; }
.qm .cm-label:first-child { margin-top: 0; }
.qq-choices.qm-kind { display: grid; grid-template-columns: 1fr 1fr; margin-top: 0; }
.qm-search { position: relative; }
.qm-search svg { position: absolute; left: 12px; top: 50%; transform: translateY(-50%); color: var(--text-tertiary); pointer-events: none; }
.qm-search .cm-field { padding-left: 36px; }
.qm-found { display: grid; margin-top: 6px; border: 1px solid var(--border); border-radius: 12px; overflow: hidden; }
.qm-found button { display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 6px 12px; border: none; border-top: 1px solid var(--border-light); background: none; color: inherit; font: inherit; font-size: .86rem; text-align: left; cursor: pointer; }
.qm-found button:first-child { border-top: none; }
.qm-found button:hover { background: var(--bg-hover); }
.qm-found b { font-weight: 600; }
.qm-found span { min-width: 0; overflow: hidden; color: var(--text-secondary); text-overflow: ellipsis; white-space: nowrap; }
.qm-picked { display: flex; align-items: center; gap: 10px; min-height: 40px; }
.qm-picked span { padding: 2px 8px; border-radius: 8px; background: var(--primary-ghost); color: var(--primary); font-size: .74rem; font-weight: 600; }
.qm-picked .cm-link { margin-left: auto; }
.qq-choices.qm-packages { display: grid; grid-template-columns: repeat(3, 1fr); margin-top: 0; }
.qm-packages .qq-choice { min-width: 0; }
.qm-price { display: flex; align-items: center; gap: 10px; }
.qm-price > span { font-size: 1.2rem; font-weight: 600; color: var(--text-secondary); }
.qm-price .cm-field { width: 140px; height: 46px; font-size: 1.25rem; font-weight: 700; }
.qm-rate { margin: 8px 0 0; font-size: .8rem; color: var(--text-secondary); }
.qm-rate.low { color: var(--danger); }
.qm-go { display: grid; grid-template-columns: 1fr auto; gap: 8px; margin-top: 18px; }
.qm-start { margin-top: 14px; font-size: .8rem; color: var(--text-secondary); }
.qm-work { margin: 0 0 12px; padding: 9px 12px; border-radius: 10px; background: var(--warning-bg); font-size: .82rem; }
.qm-done { margin: 0 0 16px; line-height: 1.5; }
.qm-after { display: grid; gap: 8px; }
@media (max-width: 760px) { .roi-overlay .roi-card.qm { height: auto; max-height: 92dvh; align-self: flex-end; border-radius: var(--radius-xl) var(--radius-xl) 0 0; } }
`;
