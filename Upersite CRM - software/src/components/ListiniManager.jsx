import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './ListiniManager.css';
import {
    LISTINO_GROUPS, LISTINO_DEFAULTS, NAME_GROUPS, STANDARD_ID, addListino, buildListinoFile, cleanListinoOverrides, cleanNames,
    deleteListino, findListinoByName, getAllListini, getListino, getListiniState, importListini, parseListinoFile,
    renameListino, rowLabel, selectListino, diffListini,
} from '../utils/calcListino';

const TABS = [['view', 'Vista'], ['prices', 'Prezzi e ore'], ['compare', 'Confronta'], ['names', 'Nomi delle voci']];
const FIELDS = [['price', 'Prezzo €'], ['market', 'Mercato €'], ['hours', 'Ore']];

const number = (n) => String(n).replace('.', ',');
const fileSafe = (name) => name.replace(/[\\/:*?"<>|]+/g, '').trim() || 'listino';
const parsed = (text) => {
    const n = parseFloat(String(text).trim().replace(',', '.'));
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
};

function downloadJson(data, name) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ListiniManager({ settings, updateSettings, start, onClose }) {
    const { listini, activeId } = getListiniState(settings);
    const all = getAllListini(settings);
    const [selectedId, setSelectedId] = useState(start.id);
    const [tab, setTab] = useState(start.tab);
    const [draft, setDraft] = useState({});
    const [names, setNames] = useState(null);
    const [json, setJson] = useState(null);
    const [creating, setCreating] = useState(null);
    const [pending, setPending] = useState(null);
    const [message, setMessage] = useState(null);
    const fileRef = useRef(null);

    const selected = all.find(l => l.id === selectedId) || all[0];
    const isStandard = selected.id === STANDARD_ID;
    const saved = getListino(selected.prezzi);
    const dirty = Object.keys(draft).length > 0 || names !== null || json !== null;
    const discard = () => { setDraft({}); setNames(null); setJson(null); };

    const leave = (go) => {
        if (dirty && !confirm('Ci sono modifiche non salvate. Le perdi?')) return;
        discard();
        setMessage(null);
        go();
    };
    const close = () => leave(onClose);
    const closeRef = useRef(close);
    useEffect(() => { closeRef.current = close; });
    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); } };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    }, []);

    const create = (e) => {
        e.preventDefault();
        if (!creating.name.trim()) return;
        const source = all.find(l => l.id === creating.from);
        const change = addListino(settings, creating.name, source?.prezzi || {}, false);
        updateSettings(change);
        setSelectedId(change.calcListini[change.calcListini.length - 1].id);
        setTab('prices');
        setCreating(null);
        setMessage({ ok: true, text: 'Listino creato. Il listino in uso non è cambiato.' });
    };
    const openCreate = (from) => leave(() => {
        const source = all.find(l => l.id === from);
        setCreating({ name: from === STANDARD_ID ? 'Nuovo listino' : `${source.nome} (copia)`, from });
    });
    const rename = () => {
        const name = prompt('Nuovo nome del listino', selected.nome);
        if (name?.trim()) updateSettings(renameListino(settings, selected.id, name));
    };
    const remove = () => {
        if (!confirm(`Eliminare il listino «${selected.nome}»?${selected.id === activeId ? ' Verrà usato Standard.' : ''} I preventivi già salvati mantengono i loro prezzi.`)) return;
        updateSettings(deleteListino(settings, selected.id));
        discard();
        setSelectedId(STANDARD_ID);
    };

    const nextPrices = () => {
        const out = { ...saved };
        Object.entries(draft).forEach(([key, text]) => {
            const value = String(text).trim() === '' ? LISTINO_DEFAULTS[key] : parsed(text);
            if (value !== null) out[key] = value;
        });
        return cleanListinoOverrides(out);
    };
    const savePrices = () => {
        updateSettings(importListini(settings, [{ nome: selected.nome, prezzi: nextPrices(), replaceId: selected.id }]));
        setDraft({});
        setMessage({ ok: true, text: 'Salvato.' });
    };
    const toStandard = () => setDraft(Object.fromEntries(Object.keys(selected.prezzi || {}).map(key => [key, String(LISTINO_DEFAULTS[key])])));

    const editJson = () => {
        setMessage(null);
        setJson(JSON.stringify({ nome: selected.nome, prezzi: saved }, null, 2));
    };
    const saveJson = () => {
        try {
            let data;
            try { data = JSON.parse(json); } catch { throw new Error('Il testo non è un JSON valido: controlla virgole e virgolette.'); }
            const [item] = parseListinoFile(JSON.stringify({ formato: 'upersite-listino', versione: 1, listini: [data] }));
            if (item.discarded.length) throw new Error(`Voci sconosciute o non numeriche: ${item.discarded.join(', ')}`);
            let change = importListini(settings, [{ nome: selected.nome, prezzi: item.prezzi, replaceId: selected.id }]);
            if (item.nome !== selected.nome) change = renameListino({ ...settings, ...change }, selected.id, item.nome);
            updateSettings(change);
            setJson(null);
            setMessage({ ok: true, text: 'Salvato.' });
        } catch (err) {
            setMessage({ ok: false, text: err.message });
        }
    };

    const savedNames = cleanNames(settings.calcNames);
    const saveNames = () => {
        updateSettings({ calcNames: cleanNames(names) });
        setNames(null);
        setMessage({ ok: true, text: 'Nomi salvati: valgono per calcolatore, preventivi nuovi e listini.' });
    };

    const readFile = async (e) => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        setMessage(null);
        setPending(null);
        try {
            if (file.size > 1024 * 1024) throw new Error('Il file è troppo grande per essere un listino.');
            setPending(parseListinoFile(await file.text()).map(item => ({ ...item, existingId: findListinoByName(settings, item.nome)?.id || null, mode: 'copy' })));
        } catch (err) {
            setMessage({ ok: false, text: err.message });
        }
    };
    const confirmImport = () => {
        updateSettings(importListini(settings, pending.map(p => ({ ...p, replaceId: p.mode === 'replace' ? p.existingId : null }))));
        setMessage({ ok: true, text: `${pending.length === 1 ? '1 listino importato' : `${pending.length} listini importati`}. Il listino in uso non è cambiato.` });
        setPending(null);
    };

    return createPortal(
        <div className="modal-overlay lm-overlay" onClick={e => { if (e.target === e.currentTarget) close(); }}>
            <div className="lm animate-scale-in" role="dialog" aria-modal="true" aria-label="Gestore listini">
                <header className="lm-head">
                    <h2>Gestore listini</h2>
                    <button type="button" className="lm-x" aria-label="Chiudi il gestore" onClick={close}>✕</button>
                </header>
                <aside className="lm-side">
                    <div className="lm-list">
                        {all.map(l => (
                            <button key={l.id} type="button" className={`lm-item${l.id === selected.id ? ' on' : ''}`} onClick={() => l.id !== selected.id && leave(() => setSelectedId(l.id))}>
                                <span>{l.nome}</span>
                                {l.id === activeId && <span className="lm-badge">In uso</span>}
                            </button>
                        ))}
                    </div>
                    <div className="lm-side-actions">
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => openCreate(STANDARD_ID)}>+ Nuovo listino</button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => fileRef.current.click()}>Importa JSON</button>
                        <button type="button" className="btn btn-secondary btn-sm" disabled={!listini.length} onClick={() => downloadJson(buildListinoFile(listini), 'listini.json')}>Esporta tutti</button>
                        <input ref={fileRef} type="file" accept=".json,application/json" onChange={readFile} hidden />
                    </div>
                </aside>
                <section className="lm-main">
                    <div className="lm-title">
                        <h3>{selected.nome}</h3>
                        <div className="lm-actions">
                            {selected.id === activeId
                                ? <span className="lm-badge">In uso</span>
                                : <button type="button" className="btn btn-primary btn-sm" onClick={() => updateSettings(selectListino(settings, selected.id))}>Usa questo</button>}
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => openCreate(selected.id)}>Duplica</button>
                            <button type="button" className="btn btn-secondary btn-sm" disabled={isStandard} onClick={rename}>Rinomina</button>
                            <button type="button" className="btn btn-secondary btn-sm" disabled={isStandard} onClick={remove}>Elimina</button>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadJson(buildListinoFile([selected]), `listino - ${fileSafe(selected.nome)}.json`)}>Esporta</button>
                        </div>
                    </div>

                    {creating && (
                        <form className="lm-box" onSubmit={create}>
                            <label>Nome<input className="input" autoFocus value={creating.name} onChange={e => setCreating({ ...creating, name: e.target.value })} /></label>
                            <label>Parti dai prezzi di
                                <select className="input" value={creating.from} onChange={e => setCreating({ ...creating, from: e.target.value })}>
                                    {all.map(l => <option key={l.id} value={l.id}>{l.nome}</option>)}
                                </select>
                            </label>
                            <button className="btn btn-primary btn-sm">Crea</button>
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCreating(null)}>Annulla</button>
                        </form>
                    )}
                    {pending && <ImportPreview pending={pending} setPending={setPending} listini={listini} onImport={confirmImport} />}
                    {message && <div className={`lm-message${message.ok ? '' : ' bad'}`} role="status">{message.text}</div>}

                    <nav className="lm-tabs" role="tablist">
                        {TABS.map(([id, label]) => (
                            <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => tab !== id && leave(() => setTab(id))}>{label}</button>
                        ))}
                    </nav>

                    <div className="lm-body">
                        {tab === 'view' && (json === null
                            ? <JsonView key={selected.id} listino={selected} onEdit={isStandard ? null : editJson} />
                            : <textarea className="lm-editor" aria-label={`JSON del listino ${selected.nome}`} spellCheck={false} value={json} onChange={e => { setMessage(null); setJson(e.target.value); }} />)}
                        {tab === 'view' && isStandard && <div className="lm-hint lm-note">Standard non si modifica. Premi «Duplica» per avere una copia tutta tua.</div>}
                        {tab === 'prices' && (
                            <>
                                {isStandard && <div className="lm-hint lm-note">Standard non si modifica. Premi «Duplica» per avere una copia tutta tua.</div>}
                                <table className="lm-table">
                                    <thead><tr><th>Voce</th>{FIELDS.map(([f, label]) => <th key={f} className="num">{label}</th>)}</tr></thead>
                                    {LISTINO_GROUPS.map(group => (
                                        <tbody key={group.title}>
                                            <tr className="lm-group"><td colSpan={4}>{group.title}</td></tr>
                                            {group.rows.map(row => (
                                                <tr key={row.price}>
                                                    <td>{rowLabel(row)}</td>
                                                    {FIELDS.map(([f]) => {
                                                        const key = row[f];
                                                        if (!key) return <td key={f} />;
                                                        const text = draft[key] ?? number(saved[key]);
                                                        const value = draft[key] === undefined ? saved[key] : draft[key].trim() === '' ? LISTINO_DEFAULTS[key] : parsed(draft[key]);
                                                        return (
                                                            <td key={f} className="num">
                                                                <input className={`input lm-cell${value !== LISTINO_DEFAULTS[key] ? ' changed' : ''}${value === null ? ' bad' : ''}`} inputMode="decimal" disabled={isStandard}
                                                                    aria-label={`${rowLabel(row)}: ${f === 'price' ? 'prezzo' : f === 'market' ? 'mercato' : 'ore'}`} title={`Standard: ${number(LISTINO_DEFAULTS[key])}`}
                                                                    value={text} onChange={e => { setMessage(null); setDraft({ ...draft, [key]: e.target.value }); }} />
                                                            </td>
                                                        );
                                                    })}
                                                </tr>
                                            ))}
                                        </tbody>
                                    ))}
                                </table>
                            </>
                        )}
                        {tab === 'compare' && <Compare key={selected.id} all={all} selected={selected} activeId={activeId} />}
                        {tab === 'names' && (
                            <>
                                <div className="lm-hint lm-note">Il nome che scrivi qui vale dappertutto: calcolatore, preventivi, confronto, listini e schede. Vuoto = nome di partenza. Vale per tutti i listini.</div>
                                {NAME_GROUPS.map(group => (
                                    <div key={group.title} className="lm-names">
                                        <h4>{group.title}</h4>
                                        {group.rows.map(([key, label]) => (
                                            <label key={key}>
                                                <span>{label}</span>
                                                <input className="input" maxLength={60} placeholder={label} value={(names || savedNames)[key] ?? ''}
                                                    onChange={e => { setMessage(null); setNames({ ...(names || savedNames), [key]: e.target.value }); }} />
                                            </label>
                                        ))}
                                    </div>
                                ))}
                            </>
                        )}
                    </div>

                    {(tab === 'prices' && !isStandard) || tab === 'names' || (tab === 'view' && json !== null) ? (
                        <footer className="lm-foot">
                            <span className="lm-hint">{dirty ? 'Modifiche non salvate' : 'Tutto salvato'}</span>
                            {tab === 'prices' && <button type="button" className="btn btn-secondary btn-sm" disabled={!Object.keys(selected.prezzi || {}).length} onClick={toStandard}>Riporta a Standard</button>}
                            <button type="button" className="btn btn-secondary btn-sm" disabled={!dirty} onClick={() => { discard(); setMessage(null); }}>Annulla modifiche</button>
                            <button type="button" className="btn btn-primary btn-sm" disabled={!dirty} onClick={tab === 'names' ? saveNames : tab === 'view' ? saveJson : savePrices}>Salva</button>
                        </footer>
                    ) : null}
                </section>
            </div>
        </div>,
        document.body,
    );
}

function JsonView({ listino, onEdit }) {
    const [copied, setCopied] = useState(false);
    const prices = getListino(listino.prezzi);
    const labels = {};
    LISTINO_GROUPS.forEach(g => g.rows.forEach(r => {
        labels[r.price] = rowLabel(r);
        if (r.market) labels[r.market] = `${rowLabel(r)}, mercato`;
        if (r.hours) labels[r.hours] = `${rowLabel(r)}, ore`;
    }));
    const keys = Object.keys(prices);
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(JSON.stringify(buildListinoFile([listino]), null, 2));
            setCopied(true);
        } catch { setCopied(false); }
    };
    const line = (content, key, extra = '') => <li key={key} className={extra}>{content}</li>;
    return (
        <div className="lm-json">
            <div className="lm-json-bar">
                <span>{fileSafe(listino.nome)}.json · sola lettura</span>
                <span className="lm-json-tools">
                    <button type="button" onClick={copy}>{copied ? 'Copiato' : 'Copia'}</button>
                    {onEdit && <button type="button" onClick={onEdit}>Modifica</button>}
                </span>
            </div>
            <ol>
                {line(<code>{'{'}</code>, 'a')}
                {line(<code>{'  '}<b>"nome"</b>: <em>{JSON.stringify(listino.nome)}</em>,</code>, 'b')}
                {line(<code>{'  '}<b>"prezzi"</b>: {'{'}</code>, 'c')}
                {keys.map((key, i) => line(
                    <><code>{'    '}<b>"{key}"</b>: <u>{prices[key]}</u>{i < keys.length - 1 ? ',' : ''}</code><small>{labels[key] || ''}</small></>,
                    key, prices[key] !== LISTINO_DEFAULTS[key] ? 'changed' : '',
                ))}
                {line(<code>{'  }'}</code>, 'd')}
                {line(<code>{'}'}</code>, 'e')}
            </ol>
        </div>
    );
}

function Compare({ all, selected, activeId }) {
    const others = all.filter(l => l.id !== selected.id);
    const [otherId, setOtherId] = useState(() => (others.find(l => l.id === activeId) || others[0])?.id);
    const [onlyDifferent, setOnlyDifferent] = useState(true);
    const other = others.find(l => l.id === otherId) || others[0];
    if (!other) return <div className="lm-hint lm-note">Serve almeno un altro listino: premi «Duplica».</div>;
    const mine = getListino(selected.prezzi);
    const theirs = getListino(other.prezzi);
    const different = diffListini(other.prezzi, selected.prezzi);
    const groups = LISTINO_GROUPS.map(group => ({
        title: group.title,
        rows: group.rows.flatMap(row => FIELDS.filter(([f]) => row[f]).map(([f]) => ({
            key: row[f], label: f === 'price' ? rowLabel(row) : `${rowLabel(row)} · ${f === 'market' ? 'mercato' : 'ore'}`, unit: f === 'hours' ? 'h' : '€',
        }))).filter(r => !onlyDifferent || mine[r.key] !== theirs[r.key]),
    })).filter(g => g.rows.length);
    const show = (n, unit) => (unit === 'h' ? `${number(n)} h` : `€ ${number(n)}`);
    return (
        <>
            <div className="lm-compare-bar">
                <label>Confronta con
                    <select className="input" value={other.id} onChange={e => setOtherId(e.target.value)}>
                        {others.map(l => <option key={l.id} value={l.id}>{l.nome}</option>)}
                    </select>
                </label>
                <label className="lm-check"><input type="checkbox" checked={onlyDifferent} onChange={e => setOnlyDifferent(e.target.checked)} />Solo le differenze</label>
                <span className="lm-hint">{different.length === 1 ? '1 voce diversa' : `${different.length} voci diverse`}</span>
            </div>
            {groups.length === 0
                ? <div className="lm-hint lm-note">I due listini sono identici.</div>
                : (
                    <table className="lm-table">
                        <thead><tr><th>Voce</th><th className="num">{selected.nome}</th><th className="num">{other.nome}</th><th className="num">Differenza</th></tr></thead>
                        {groups.map(group => (
                            <tbody key={group.title}>
                                <tr className="lm-group"><td colSpan={4}>{group.title}</td></tr>
                                {group.rows.map(r => {
                                    const delta = Math.round((mine[r.key] - theirs[r.key]) * 100) / 100;
                                    return (
                                        <tr key={r.key}>
                                            <td>{r.label}</td>
                                            <td className="num"><strong>{show(mine[r.key], r.unit)}</strong></td>
                                            <td className="num">{show(theirs[r.key], r.unit)}</td>
                                            <td className={`num ${delta > 0 ? 'up' : delta < 0 ? 'down' : ''}`}>{delta === 0 ? '=' : `${delta > 0 ? '+' : '−'}${show(Math.abs(delta), r.unit)}`}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        ))}
                    </table>
                )}
        </>
    );
}

function ImportPreview({ pending, setPending, listini, onImport }) {
    return (
        <div className="lm-box lm-import">
            <strong>Anteprima importazione</strong>
            {pending.map((item, i) => {
                const target = item.mode === 'replace' ? listini.find(l => l.id === item.existingId) : null;
                const changes = diffListini(target?.prezzi || {}, item.prezzi);
                return (
                    <div key={i}>
                        <span>{item.nome}</span>
                        {item.existingId && (
                            <select className="input" value={item.mode} onChange={e => setPending(pending.map((p, j) => (j === i ? { ...p, mode: e.target.value } : p)))}>
                                <option value="copy">Salva come copia</option>
                                <option value="replace">Sostituisci quello esistente</option>
                            </select>
                        )}
                        <details>
                            <summary>{changes.length === 1 ? '1 voce diversa' : `${changes.length} voci diverse`} {target ? 'dal listino che sostituisci' : 'da Standard'}</summary>
                            {changes.map(c => <div key={c.key}>{c.label}: {number(c.from)} → <strong>{number(c.to)}</strong></div>)}
                        </details>
                        {item.discarded.length > 0 && <div className="lm-message bad">Voci ignorate (sconosciute o non numeriche): {item.discarded.join(', ')}</div>}
                    </div>
                );
            })}
            <div className="lm-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={onImport}>Importa</button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPending(null)}>Annulla</button>
            </div>
        </div>
    );
}
