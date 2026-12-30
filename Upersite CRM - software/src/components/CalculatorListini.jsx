import { useState } from 'react';
import ListiniManager from './ListiniManager';
import './ListiniManager.css';
import { CALC_PACKAGE_NAMES, getAllListini, getListino, getListiniState, selectListino } from '../utils/calcListino';

const euro = (n) => `€ ${String(n).replace('.', ',')}`;

export default function CalculatorListini({ settings, updateSettings }) {
    const { activeId } = getListiniState(settings);
    const all = getAllListini(settings);
    const active = all.find(l => l.id === activeId);
    const [open, setOpen] = useState(null);

    return (
        <div className="detail-group">
            <div className="lm-over-head">
                <div>
                    <label className="input-label">Listini</label>
                    <div className="lm-hint">{all.length === 1 ? '1 listino' : `${all.length} listini`} · in uso <strong>{active.nome}</strong></div>
                </div>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setOpen({ id: activeId, tab: 'prices' })}>Gestisci listini</button>
            </div>
            <div className="lm-cards">
                {all.map(l => {
                    const prices = getListino(l.prezzi);
                    const changed = Object.keys(l.prezzi || {}).length;
                    const used = l.id === activeId;
                    return (
                        <div key={l.id} className={`lm-card${used ? ' used' : ''}`}>
                            <button type="button" className="lm-card-main" aria-label={`Vedi il listino ${l.nome}`} onClick={() => setOpen({ id: l.id, tab: 'view' })}>
                                <span className="lm-card-top">
                                    <strong>{l.nome}</strong>
                                    {used && <span className="lm-badge">In uso</span>}
                                </span>
                                <span className="lm-hint">{l.id === 'standard' ? 'Prezzi di partenza' : changed === 0 ? 'Uguale a Standard' : changed === 1 ? '1 voce diversa' : `${changed} voci diverse`}</span>
                                <span className="lm-packs">
                                    {['base', 'pro', 'premium'].map(p => (
                                        <span key={p}><i>{CALC_PACKAGE_NAMES[p]}</i><b>{euro(prices[`pkg_${p}`])}</b></span>
                                    ))}
                                </span>
                            </button>
                            {l.id !== 'standard' || !used ? (
                                <div className="lm-card-actions">
                                    {l.id !== 'standard' && <button type="button" aria-label={`Modifica il listino ${l.nome}`} onClick={() => setOpen({ id: l.id, tab: 'prices' })}>Modifica</button>}
                                    {!used && <button type="button" onClick={() => updateSettings(selectListino(settings, l.id))}>Usa questo</button>}
                                </div>
                            ) : null}
                        </div>
                    );
                })}
            </div>
            {open && <ListiniManager settings={settings} updateSettings={updateSettings} start={open} onClose={() => setOpen(null)} />}
        </div>
    );
}
