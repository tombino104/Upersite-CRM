import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Sparkles, Square, X } from 'lucide-react';

export function SiteMenu({ label, icon, items, title, bare = false, right = false }) {
    const [open, setOpen] = useState(false);
    const box = useRef(null);
    useEffect(() => {
        if (!open) return undefined;
        const away = e => { if (!box.current?.contains(e.target)) setOpen(false); };
        const key = e => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
        document.addEventListener('pointerdown', away, true);
        window.addEventListener('keydown', key, true);
        return () => { document.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', key, true); };
    }, [open]);
    return (
        <span className="st-menu" ref={box}>
            <button type="button" className={bare ? 'st-icon' : 'st-btn'} title={title} aria-label={title || label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
                {icon}{label}{!bare && <ChevronDown size={13} aria-hidden="true" />}
            </button>
            {open && (
                <span className={`st-menu-list${right ? ' right' : ''}`} role="menu">
                    {items.filter(Boolean).map(i => (i.heading
                        ? <span key={i.heading} className="st-menu-head">{i.heading}</span>
                        : <button key={i.label} type="button" role="menuitem" disabled={i.disabled} className={i.danger ? 'danger' : ''} onClick={() => { setOpen(false); i.onPick(); }}>{i.icon}{i.label}</button>))}
                </span>
            )}
        </span>
    );
}

export function SiteImport({ title, hint, accept, count, actions, onClose }) {
    const [text, setText] = useState('');
    const [error, setError] = useState('');
    const file = useRef(null);
    let found = '';
    if (text.trim()) { try { found = count(text); } catch (e) { found = e.message; } }
    const read = async e => {
        const picked = e.target.files[0];
        e.target.value = '';
        if (!picked) return;
        if (picked.size > 2 * 1024 * 1024) { setError('Il file è troppo grande: al massimo 2 MB.'); return; }
        setError('');
        setText(await picked.text());
    };
    const pick = action => {
        try { action(text); onClose(); } catch (e) { setError(e.message); }
    };
    return (
        <div className="st-import" role="dialog" aria-label={title} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}>
            <div className="st-import-box">
                <div className="st-import-head"><strong>{title}</strong><button type="button" className="st-icon" aria-label="Chiudi" onClick={onClose}><X size={16} /></button></div>
                <p>{hint}</p>
                <textarea className="input" autoFocus spellCheck={false} aria-label="Testo da importare" value={text} onChange={e => { setError(''); setText(e.target.value); }} />
                <div className={`st-hint${error ? ' bad' : ''}`} role="status">{error || found}</div>
                <div className="st-row">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => file.current.click()}>Scegli un file</button>
                    <input ref={file} type="file" accept={accept} hidden onChange={read} />
                    <span className="st-grow" />
                    {actions.map((a, i) => <button key={a.label} type="button" disabled={!text.trim()} className={`btn btn-sm ${i ? 'btn-secondary' : 'btn-primary'}`} onClick={() => pick(a.onPick)}>{a.label}</button>)}
                </div>
            </div>
        </div>
    );
}

export function SiteAsk({ placeholder, onAsk, onClose }) {
    const [text, setText] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const stop = useRef(null);
    useEffect(() => () => stop.current?.abort(), []);
    const send = async e => {
        e.preventDefault();
        if (busy || !text.trim()) return;
        const control = new AbortController();
        stop.current = control;
        setBusy(true);
        setError('');
        try {
            await onAsk(text.trim(), control.signal);
            if (!control.signal.aborted) setText('');
        } catch (err) {
            if (!control.signal.aborted) setError(err.message);
        }
        setBusy(false);
    };
    return (
        <form className="st-ask" onSubmit={send}>
            <Sparkles size={16} aria-hidden="true" />
            <input className="input" autoFocus aria-label="Richiesta per l'AI" placeholder={placeholder} value={text} disabled={busy} onChange={e => setText(e.target.value)}
                onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }} />
            {busy
                ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => { stop.current.abort(); setBusy(false); }}><Square size={12} /> Ferma</button>
                : <button className="btn btn-primary btn-sm" disabled={!text.trim()}>Chiedi</button>}
            <button type="button" className="st-icon" aria-label="Chiudi l'AI" onClick={onClose}><X size={16} /></button>
            {(busy || error) && <span className={`st-hint${error ? ' bad' : ''}`} role="status">{error || 'Ci sto lavorando…'}</span>}
        </form>
    );
}

export function Ring({ percent, size = 34 }) {
    const r = size / 2 - 3;
    const length = 2 * Math.PI * r;
    return (
        <svg className={`st-ring${percent === 100 ? ' full' : ''}`} width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
            <circle cx={size / 2} cy={size / 2} r={r} />
            <circle className="on" cx={size / 2} cy={size / 2} r={r} strokeDasharray={length} strokeDashoffset={length * (1 - percent / 100)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
            {percent === 100
                ? <path d={`M${size * 0.32} ${size * 0.52} l${size * 0.13} ${size * 0.13} l${size * 0.24} -${size * 0.27}`} />
                : <text x="50%" y="50%" dy="0.35em" textAnchor="middle">{percent}</text>}
        </svg>
    );
}
