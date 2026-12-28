import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export default function MailMenu({ icon, label, items, text = false, disabled = false }) {
    const Icon = icon;
    const [open, setOpen] = useState(false);
    const button = useRef(null);
    const menu = useRef(null);
    const close = () => { setOpen(false); button.current?.focus(); };

    useLayoutEffect(() => {
        if (!open) return;
        const box = menu.current;
        const at = button.current.getBoundingClientRect();
        const above = at.top - box.offsetHeight - 6;
        box.style.left = `${Math.max(8, Math.min(at.left, window.innerWidth - box.offsetWidth - 8))}px`;
        box.style.top = `${above > 8 ? above : Math.max(8, Math.min(at.bottom + 6, window.innerHeight - box.offsetHeight - 8))}px`;
        box.querySelector('button')?.focus();
    }, [open]);
    useEffect(() => {
        if (!open) return undefined;
        const away = e => { if (!menu.current?.contains(e.target) && !button.current?.contains(e.target)) setOpen(false); };
        const shut = () => setOpen(false);
        document.addEventListener('pointerdown', away);
        window.addEventListener('resize', shut);
        return () => { document.removeEventListener('pointerdown', away); window.removeEventListener('resize', shut); };
    }, [open]);

    const onKeyDown = e => {
        const move = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        if (e.key === 'Escape' || e.key === 'Tab') close();
        else if (move) {
            const all = [...menu.current.querySelectorAll('button')];
            all[(all.indexOf(document.activeElement) + move + all.length) % all.length]?.focus();
        } else return;
        e.preventDefault();
        e.stopPropagation();
    };

    return (
        <>
            <button ref={button} type="button" className={text ? 'btn btn-secondary' : 'me-ico'} title={text ? undefined : label} aria-label={label} aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={() => setOpen(o => !o)}><Icon size={text ? 16 : 18} aria-hidden="true" />{text && <> {label}</>}</button>
            {open && createPortal(
                <div className="ft-menu me-menu" role="menu" aria-label={label} ref={menu} onKeyDown={onKeyDown}>
                    {items.map(item => (item.onPick
                        ? <button key={item.key} type="button" role="menuitem" className={item.on ? 'on' : ''} onClick={() => { close(); item.onPick(); }}><span>{item.text}</span></button>
                        : <small key={item.key}>{item.text}</small>))}
                </div>, document.body)}
        </>
    );
}
