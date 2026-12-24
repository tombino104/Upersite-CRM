import { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, Trash2 } from 'lucide-react';
import { initialsOf, logoOf, prepareLogo } from '../utils/logo';

// Il logo di un cliente dentro un riquadro già disegnato, oppure la sua iniziale (`letters` = quante lettere)
export default function CustomerLogo({ customer, letters = 1 }) {
    const logo = logoOf(customer);
    if (!logo) return initialsOf(customer?.name).slice(0, letters);
    return <img src={logo} alt="" loading="lazy" style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit' }} />;
}

// Lo stesso, modificabile: si tocca o ci si trascina sopra un'immagine
export function LogoPicker({ customer, onChange }) {
    const input = useRef(null);
    const box = useRef(null);
    const [menu, setMenu] = useState(false);
    const [over, setOver] = useState(false);
    const [error, setError] = useState('');
    const logo = logoOf(customer);

    useEffect(() => {
        if (!menu) return undefined;
        const outside = e => { if (!box.current?.contains(e.target)) setMenu(false); };
        document.addEventListener('pointerdown', outside);
        return () => document.removeEventListener('pointerdown', outside);
    }, [menu]);

    const take = async file => {
        setOver(false);
        setMenu(false);
        if (!file) return;
        setError('');
        try { onChange(await prepareLogo(file)); } catch (e) { setError(e.message); }
    };
    return (
        <div className="logo-picker" ref={box}>
            <button type="button" className={`logo-picker-box${over ? ' over' : ''}`} title={logo ? 'Cambia il logo' : 'Aggiungi un logo o una foto'} aria-label={logo ? 'Cambia il logo' : 'Aggiungi un logo o una foto'} aria-expanded={logo ? menu : undefined}
                onClick={() => (logo ? setMenu(m => !m) : input.current.click())}
                onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
                onDrop={e => { e.preventDefault(); take([...e.dataTransfer.files].find(f => f.type.startsWith('image/'))); }}>
                <CustomerLogo customer={customer} />
                <i aria-hidden="true"><Camera size={13} /></i>
            </button>
            {menu && (
                <div className="logo-picker-menu">
                    <button type="button" onClick={() => input.current.click()}><ImagePlus size={16} /> Cambia immagine</button>
                    <button type="button" onClick={() => { setMenu(false); onChange(null); }}><Trash2 size={16} /> Togli</button>
                </div>
            )}
            {error && <div className="logo-picker-error" role="alert" onClick={() => setError('')}>{error}</div>}
            <input ref={input} type="file" accept="image/*" hidden onChange={e => { take(e.target.files[0]); e.target.value = ''; }} />
        </div>
    );
}
