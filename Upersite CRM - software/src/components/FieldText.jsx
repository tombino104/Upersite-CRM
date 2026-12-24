import { Fragment, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MAIL_FIELDS, splitFields } from '../utils/mailTemplates';

// Campo di testo che riconosce i dati tra [parentesi]: li colora e, appena scrivi "[", li suggerisce.
// Sotto c'è una vera <textarea> con il testo trasparente; i colori stanno in una copia dietro, con le stesse misure.
// Per questo il grassetto è disegnato con un contorno: non deve cambiare la larghezza delle lettere.

const plain = text => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[ _]+/g, '-');

// single: una riga sola (oggetto) · actualValue(campo): se il dato c'è già si inserisce quello, non il segno
export default function FieldText({ value, onChange, single = false, actualValue, fields = MAIL_FIELDS, className = '', style, textRef, ...rest }) {
    const own = useRef(null);
    const area = textRef || own;
    const marker = useRef(null);
    const list = useRef(null);
    const [typing, setTyping] = useState(null); // { at, query, index }: "[" aperta in posizione `at`

    const found = useMemo(() => {
        if (!typing) return [];
        const query = plain(typing.query);
        const starts = fields.filter(f => f.id.startsWith(query));
        return [...starts, ...fields.filter(f => !starts.includes(f) && (f.id.includes(query) || plain(f.label).includes(query)))].slice(0, 30);
    }, [typing, fields]);
    const open = found.length > 0;
    const active = open ? Math.min(typing.index, found.length - 1) : 0;

    // L'elenco sta sotto la parentesi aperta, e segue la pagina se scorre
    useLayoutEffect(() => {
        if (!open) return undefined;
        const place = () => {
            const box = list.current;
            const at = marker.current?.getBoundingClientRect();
            if (!box || !at) return;
            const below = at.bottom + 6 + box.offsetHeight < window.innerHeight || at.top < box.offsetHeight + 12;
            box.style.left = `${Math.max(8, Math.min(at.left, window.innerWidth - box.offsetWidth - 8))}px`;
            box.style.top = `${below ? at.bottom + 6 : at.top - box.offsetHeight - 6}px`;
        };
        place();
        window.addEventListener('scroll', place, true);
        window.addEventListener('resize', place);
        return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('resize', place); };
    }, [open, value, found.length]);
    useLayoutEffect(() => { if (open) list.current?.children[active]?.scrollIntoView({ block: 'nearest' }); }, [open, active]);

    const look = el => {
        const before = el.value.slice(0, el.selectionStart);
        const match = el.selectionStart === el.selectionEnd && /\[([a-zà-ù0-9 _-]{0,24})$/i.exec(before);
        setTyping(match ? prev => ({ at: match.index, query: match[1], index: prev?.query === match[1] ? prev.index : 0 }) : null);
    };
    const pick = field => {
        const el = area.current;
        const rest_ = /^[a-zà-ù0-9_-]*\]/i.exec(value.slice(el.selectionStart));
        const text = actualValue?.(field) || `[${field.id}]`;
        el.focus();
        el.setSelectionRange(typing.at, el.selectionStart + (rest_ ? rest_[0].length : 0));
        // insertText tiene in vita "Annulla" (Ctrl+Z)
        if (!document.execCommand('insertText', false, text)) {
            el.setRangeText(text, el.selectionStart, el.selectionEnd, 'end');
            onChange(el.value);
        }
        setTyping(null);
    };
    const onKeyDown = e => {
        if (open && !e.nativeEvent.isComposing) {
            const move = { ArrowDown: 1, ArrowUp: -1 }[e.key];
            if (move) setTyping(t => ({ ...t, index: (active + move + found.length) % found.length }));
            else if (e.key === 'Enter' || e.key === 'Tab') pick(found[active]);
            else if (e.key === 'Escape') setTyping(null);
            else return;
            e.preventDefault();
            e.stopPropagation();
        } else if (single && e.key === 'Enter') e.preventDefault();
    };

    // Verde: si riempie da solo. Arancione: non esiste, oppure (scrivendo a un cliente) nella scheda quel dato manca
    const pieces = splitFields(value, typing && open ? typing.at : -1);
    return (
        <div className={`ft${single ? ' single' : ''} ${className}`} style={style}>
            <div className="ft-back" aria-hidden="true">
                {pieces.map((p, i) => (p.mark ? <span key={i} ref={marker} /> : p.field ? <b key={i} className={p.known && !(actualValue && !/^\[(foto|accetta)/i.test(p.text)) ? '' : 'free'}>{p.text}</b> : <Fragment key={i}>{p.text}</Fragment>))}
                {'\u200b'}
            </div>
            <textarea
                rows={1} {...rest} ref={area} value={value} aria-autocomplete="list" aria-expanded={open}
                onChange={e => { onChange(single ? e.target.value.replace(/\s*\n\s*/g, ' ') : e.target.value); look(e.target); }}
                onKeyDown={onKeyDown} onKeyUp={e => { if (/^(Arrow(Left|Right)|Home|End)$/.test(e.key)) look(e.target); }} onClick={e => look(e.target)} onBlur={() => setTyping(null)}
            />
            {open && createPortal(
                <div className="ft-menu" role="listbox" aria-label="Dati da inserire" ref={list}>
                    {found.map((f, i) => {
                        const now = actualValue?.(f);
                        return (
                            <button key={f.id} type="button" role="option" aria-selected={i === active} className={i === active ? 'on' : ''} tabIndex={-1}
                                onPointerDown={e => e.preventDefault()} onClick={() => pick(f)}>
                                <b>[{f.id}]</b><span>{now || f.label}</span>
                            </button>
                        );
                    })}
                </div>, document.body)}
        </div>
    );
}

// Pulsanti con tutti i dati, divisi per argomento
export function FieldButtons({ onPick, fields = MAIL_FIELDS }) {
    const groups = [...new Set(fields.map(f => f.group))];
    return (
        <div className="ft-groups">
            {groups.map(g => (
                <div key={g} role="group" aria-label={g}>
                    <span>{g}</span>
                    {fields.filter(f => f.group === g).map(f => <button key={f.id} type="button" title={f.label} onPointerDown={e => e.preventDefault()} onClick={() => onPick(`[${f.id}]`)}>[{f.id}]</button>)}
                </div>
            ))}
        </div>
    );
}
